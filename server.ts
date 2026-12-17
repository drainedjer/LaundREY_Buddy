import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import type {
  LaundryType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PublicOrderTrackResult,
  SalesReportData,
  ServiceType,
  UserRole,
} from './src/types.ts';
import {
  createSession,
  getActiveSession,
  hashPassword,
  MAX_FAILED_ATTEMPTS,
  revokeSession,
  revokeUserSessions,
  verifyPassword,
  type SessionRecord,
} from './server/auth.ts';
import {
  appendAuditLog,
  computeOrderFinancials,
  createBackupSnapshot,
  hydrateOrder,
  listBackups,
  loadDb,
  readBackupByFilename,
  sanitizeUser,
  saveDb,
  validateRestoredState,
} from './server/store.ts';

interface AuthenticatedRequest extends Request {
  session?: SessionRecord;
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Received',
  'Washing',
  'Drying',
  'Ready for Pickup',
  'Released',
];

const VALID_PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'GCash', 'Maya'];

const VALID_LAUNDRY_TYPES: LaundryType[] = [
  'Regular Clothes',
  'Comforter',
  'Blankets',
  'Pillowcases',
  'Curtains',
  'Towels',
  'Special Request',
];

const VALID_SERVICE_TYPES: ServiceType[] = [
  'Wash & Dry',
  'Wash, Dry & Fold',
  'Wash Only',
  'Dry Only',
  'Comforter / Heavy Wash',
  'Press / Iron',
];

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return undefined;
  if (!header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const session = getActiveSession(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or unauthorized. Please sign in again.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.user_id === session.user_id);
  if (!user || user.account_status !== 'Active' || user.is_locked) {
    revokeSession(token);
    res.status(403).json({ error: 'Your account is inactive or locked.' });
    return;
  }

  req.session = session;
  next();
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.user_role !== 'Owner') {
    res.status(403).json({ error: 'Owner authorization is required for this action.' });
    return;
  }
  next();
}

function isValidPhilippineMobile(contact: string): boolean {
  return /^09\d{9}$/.test(contact.trim());
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // =========================================================================
  // PUBLIC ROUTES (Auth bootstrap status, Login, Customer Order Status UC-01)
  // =========================================================================

  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const db = loadDb();
    const hasOwner = db.users.some((u) => u.user_role === 'Owner');
    res.json({
      owner_configured: hasOwner,
      env_managed: Boolean(process.env.OWNER_INITIAL_PASSWORD?.trim()),
    });
  });

  app.post('/api/auth/setup-owner', (req, res) => {
    if (process.env.OWNER_INITIAL_PASSWORD?.trim()) {
      res.status(403).json({ error: 'Owner password is managed by environment configuration.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.user_role === 'Owner')) {
      res.status(403).json({ error: 'Owner account is already configured.' });
      return;
    }

    const { full_name, username, password } = req.body as {
      full_name?: string;
      username?: string;
      password?: string;
    };

    const cleanUsername = (username ?? 'owner').trim().toLowerCase();
    const cleanFullName = (full_name ?? 'Raynaldo Rivera').trim();
    if (!/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
      res.status(400).json({ error: 'Username must be 3–30 alphanumeric characters.' });
      return;
    }
    if (!cleanFullName || cleanFullName.length < 2) {
      res.status(400).json({ error: 'Owner full name is required.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const ownerUser = {
      user_id: db.nextIds.user++,
      username: cleanUsername,
      full_name: cleanFullName,
      password_hash: hashPassword(password),
      user_role: 'Owner' as UserRole,
      account_status: 'Active' as const,
      failed_attempts: 0,
      is_locked: false,
      created_at: new Date().toISOString(),
    };

    db.users.unshift(ownerUser);
    appendAuditLog(
      db,
      { user_id: ownerUser.user_id, username: ownerUser.username },
      'OWNER_BOOTSTRAP',
      'users',
      String(ownerUser.user_id),
      `Initial owner account '${ownerUser.username}' claimed.`,
    );
    saveDb(db);

    const session = createSession(ownerUser);
    res.status(201).json({
      token: session.token,
      user: sanitizeUser(ownerUser),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body as { username?: string; password?: string };
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const db = loadDb();
    const cleanUsername = username.trim().toLowerCase();
    const user = db.users.find((u) => u.username.toLowerCase() === cleanUsername);

    if (!user) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (user.account_status !== 'Active') {
      res.status(403).json({ error: 'This account has been deactivated. Contact the owner.' });
      return;
    }

    if (user.is_locked) {
      res.status(423).json({
        error: 'Account locked after 5 failed login attempts. Ask the owner to unlock your account.',
      });
      return;
    }

    // Check env override for owner account if OWNER_INITIAL_PASSWORD is set
    const envOwnerPass = process.env.OWNER_INITIAL_PASSWORD?.trim();
    const passwordValid =
      user.user_role === 'Owner' && envOwnerPass
        ? password === envOwnerPass
        : verifyPassword(password, user.password_hash);

    if (!passwordValid) {
      user.failed_attempts += 1;
      if (user.failed_attempts >= MAX_FAILED_ATTEMPTS) {
        user.is_locked = true;
      }
      saveDb(db);

      const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - user.failed_attempts);
      res.status(user.is_locked ? 423 : 401).json({
        error: user.is_locked
          ? 'Account locked after 5 failed login attempts. Contact the owner.'
          : `Invalid username or password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      });
      return;
    }

    user.failed_attempts = 0;
    user.is_locked = false;
    appendAuditLog(
      db,
      { user_id: user.user_id, username: user.username },
      'LOGIN',
      'users',
      String(user.user_id),
      `${user.user_role} signed in.`,
    );
    saveDb(db);

    const session = createSession(user);
    res.json({
      token: session.token,
      user: sanitizeUser(user),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const session = getActiveSession(token);
    if (session) {
      const db = loadDb();
      appendAuditLog(
        db,
        { user_id: session.user_id, username: session.username },
        'LOGOUT',
        'users',
        String(session.user_id),
        'User signed out.',
      );
      saveDb(db);
      revokeSession(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.user_id === req.session!.user_id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // UC-01: Public Customer Check Order Status (Privacy-preserving RA 10173 compliant)
  app.get('/api/public/track-order', (req, res) => {
    const rawQuery = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim() : '';
    if (!rawQuery) {
      res.status(400).json({ error: 'Please enter an Order ID (for example, O-001).' });
      return;
    }

    const db = loadDb();
    const normalized = rawQuery.toUpperCase();
    const order = db.laundry_orders.find(
      (o) =>
        o.order_number.toUpperCase() === normalized ||
        String(o.order_id) === rawQuery,
    );

    if (!order) {
      res.status(404).json({ error: `No laundry order found matching "${rawQuery}".` });
      return;
    }

    const customer = db.customers.find((c) => c.customer_id === order.customer_id);
    const firstName = customer ? customer.customer_name.split(' ')[0] : 'Customer';
    const { amount_paid, remaining_balance, payment_status } = computeOrderFinancials(db, order);
    const history = db.order_status_history
      .filter((h) => h.order_id === order.order_id)
      .sort((a, b) => new Date(a.update_date).getTime() - new Date(b.update_date).getTime())
      .map((h) => ({
        new_status: h.new_status,
        update_date: h.update_date,
      }));

    const result: PublicOrderTrackResult = {
      order_number: order.order_number,
      customer_first_name: firstName,
      order_date: order.order_date,
      laundry_type: order.laundry_type,
      service_type: order.service_type,
      laundry_weight: order.laundry_weight,
      total_amount: order.total_amount,
      amount_paid,
      remaining_balance,
      payment_status,
      order_status: order.order_status,
      status_history: history,
    };

    res.json({ order: result });
  });

  // =========================================================================
  // PROTECTED ROUTES (Authenticated Owner & Staff)
  // =========================================================================

  app.get('/api/rates', requireAuth, (_req, res) => {
    const db = loadDb();
    res.json({ rates: db.service_rates });
  });

  app.put('/api/rates/:rateId', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const rateId = Number(req.params.rateId);
    const { rate_per_kg, min_weight_kg, description } = req.body as {
      rate_per_kg?: number;
      min_weight_kg?: number;
      description?: string;
    };

    if (!Number.isFinite(rate_per_kg) || (rate_per_kg ?? 0) <= 0) {
      res.status(400).json({ error: 'Rate per kg must be greater than zero.' });
      return;
    }
    if (!Number.isFinite(min_weight_kg) || (min_weight_kg ?? 0) <= 0) {
      res.status(400).json({ error: 'Minimum weight must be greater than zero.' });
      return;
    }

    const db = loadDb();
    const rate = db.service_rates.find((r) => r.rate_id === rateId);
    if (!rate) {
      res.status(404).json({ error: 'Service rate not found.' });
      return;
    }

    rate.rate_per_kg = Number(rate_per_kg);
    rate.min_weight_kg = Number(min_weight_kg);
    if (typeof description === 'string' && description.trim()) {
      rate.description = description.trim();
    }

    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'UPDATE_RATE',
      'service_rates',
      String(rateId),
      `Updated rate for ${rate.laundry_type} (${rate.service_type}) to ₱${rate.rate_per_kg}/kg.`,
    );
    saveDb(db);
    res.json({ rate });
  });

  // Customers (FR-02, UC-03)
  app.get('/api/customers', requireAuth, (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const db = loadDb();

    const list = db.customers
      .filter((c) => {
        if (!search) return true;
        return (
          c.customer_name.toLowerCase().includes(search) ||
          c.contact_number.includes(search) ||
          c.customer_code.toLowerCase().includes(search) ||
          c.address.toLowerCase().includes(search)
        );
      })
      .map((c) => {
        const orders = db.laundry_orders.filter((o) => o.customer_id === c.customer_id);
        const totalSpent = orders.reduce((sum, o) => sum + o.total_amount, 0);
        const balance = orders.reduce(
          (sum, o) => sum + computeOrderFinancials(db, o).remaining_balance,
          0,
        );
        return {
          ...c,
          order_count: orders.length,
          total_billed: Math.round(totalSpent * 100) / 100,
          outstanding_balance: Math.round(balance * 100) / 100,
        };
      })
      .sort((a, b) => b.customer_id - a.customer_id);

    res.json({ customers: list });
  });

  app.get('/api/customers/:customerId', requireAuth, (req, res) => {
    const customerId = Number(req.params.customerId);
    const db = loadDb();
    const customer = db.customers.find((c) => c.customer_id === customerId);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }
    const orders = db.laundry_orders
      .filter((o) => o.customer_id === customerId)
      .sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime())
      .map((o) => hydrateOrder(db, o, true));

    res.json({ customer, orders });
  });

  app.post('/api/customers', requireAuth, (req: AuthenticatedRequest, res) => {
    const { customer_name, contact_number, address } = req.body as {
      customer_name?: string;
      contact_number?: string;
      address?: string;
    };

    const name = (customer_name ?? '').trim();
    const contact = (contact_number ?? '').trim();
    const addr = (address ?? '').trim();

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Customer name must be 2 to 100 characters.' });
      return;
    }
    if (!isValidPhilippineMobile(contact)) {
      res.status(400).json({ error: 'Enter a valid 11-digit mobile number (09XXXXXXXXX).' });
      return;
    }

    const db = loadDb();
    const duplicate = db.customers.find(
      (c) =>
        c.contact_number === contact ||
        c.customer_name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      res.status(409).json({
        error: `A customer record already exists (${duplicate.customer_code} - ${duplicate.customer_name}, ${duplicate.contact_number}).`,
        existing_customer: duplicate,
      });
      return;
    }

    const id = db.nextIds.customer++;
    const customer = {
      customer_id: id,
      customer_code: `C${String(id).padStart(3, '0')}`,
      customer_name: name,
      contact_number: contact,
      address: addr,
      date_registered: new Date().toISOString().slice(0, 10),
    };

    db.customers.push(customer);
    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'CREATE_CUSTOMER',
      'customers',
      customer.customer_code,
      `Registered customer ${customer.customer_name} (${customer.contact_number}).`,
    );
    saveDb(db);
    res.status(201).json({ customer });
  });

  app.put('/api/customers/:customerId', requireAuth, (req: AuthenticatedRequest, res) => {
    const customerId = Number(req.params.customerId);
    const { customer_name, contact_number, address } = req.body as {
      customer_name?: string;
      contact_number?: string;
      address?: string;
    };

    const name = (customer_name ?? '').trim();
    const contact = (contact_number ?? '').trim();
    const addr = (address ?? '').trim();

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ error: 'Customer name must be 2 to 100 characters.' });
      return;
    }
    if (!isValidPhilippineMobile(contact)) {
      res.status(400).json({ error: 'Enter a valid 11-digit mobile number (09XXXXXXXXX).' });
      return;
    }

    const db = loadDb();
    const customer = db.customers.find((c) => c.customer_id === customerId);
    if (!customer) {
      res.status(404).json({ error: 'Customer not found.' });
      return;
    }

    const conflict = db.customers.find(
      (c) => c.customer_id !== customerId && c.contact_number === contact,
    );
    if (conflict) {
      res.status(409).json({
        error: `Another customer (${conflict.customer_name}) already uses contact number ${contact}.`,
      });
      return;
    }

    customer.customer_name = name;
    customer.contact_number = contact;
    customer.address = addr;

    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'UPDATE_CUSTOMER',
      'customers',
      customer.customer_code,
      `Updated customer profile for ${customer.customer_name}.`,
    );
    saveDb(db);
    res.json({ customer });
  });

  // Laundry Orders (FR-03, FR-04, FR-05, UC-02, UC-04)
  app.get('/api/orders', requireAuth, (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'All';
    const paymentFilter = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'All';

    const db = loadDb();
    const hydrated = db.laundry_orders
      .map((o) => hydrateOrder(db, o, true))
      .filter((o) => {
        if (statusFilter !== 'All' && o.order_status !== statusFilter) return false;
        if (paymentFilter !== 'All' && o.payment_status !== paymentFilter) return false;
        if (search) {
          return (
            o.order_number.toLowerCase().includes(search) ||
            o.customer_name.toLowerCase().includes(search) ||
            o.contact_number.includes(search) ||
            o.service_type.toLowerCase().includes(search) ||
            o.laundry_type.toLowerCase().includes(search)
          );
        }
        return true;
      })
      .sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime());

    res.json({ orders: hydrated });
  });

  app.get('/api/orders/:orderId', requireAuth, (req, res) => {
    const orderId = Number(req.params.orderId);
    const db = loadDb();
    const order = db.laundry_orders.find((o) => o.order_id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Laundry order not found.' });
      return;
    }
    res.json({ order: hydrateOrder(db, order, true) });
  });

  app.post('/api/orders', requireAuth, (req: AuthenticatedRequest, res) => {
    const {
      customer_id,
      laundry_type,
      service_type,
      laundry_weight,
      order_date,
      notes,
      initial_payment_amount,
      initial_payment_method,
      initial_reference_number,
    } = req.body as {
      customer_id?: number;
      laundry_type?: LaundryType;
      service_type?: ServiceType;
      laundry_weight?: number;
      order_date?: string;
      notes?: string;
      initial_payment_amount?: number;
      initial_payment_method?: PaymentMethod;
      initial_reference_number?: string;
    };

    const db = loadDb();
    const customer = db.customers.find((c) => c.customer_id === Number(customer_id));
    if (!customer) {
      res.status(400).json({ error: 'Please select a valid customer record.' });
      return;
    }

    if (!laundry_type || !VALID_LAUNDRY_TYPES.includes(laundry_type)) {
      res.status(400).json({ error: 'Please select a valid laundry type.' });
      return;
    }
    if (!service_type || !VALID_SERVICE_TYPES.includes(service_type)) {
      res.status(400).json({ error: 'Please select a valid service type.' });
      return;
    }

    const weight = Number(laundry_weight);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 200) {
      res.status(400).json({ error: 'Laundry weight must be between 0.1 and 200 kg.' });
      return;
    }

    // Retrieve applicable service rate (exact match first, then fallback by service_type)
    const matchedRate =
      db.service_rates.find(
        (r) => r.service_type === service_type && r.laundry_type === laundry_type,
      ) ??
      db.service_rates.find((r) => r.service_type === service_type) ??
      db.service_rates[0];

    const effectiveWeight = Math.max(weight, matchedRate.min_weight_kg);
    const totalAmount = Math.round(effectiveWeight * matchedRate.rate_per_kg * 100) / 100;

    // Validate optional initial payment if provided
    const payAmt = initial_payment_amount ? Number(initial_payment_amount) : 0;
    if (payAmt < 0 || payAmt > totalAmount) {
      res.status(400).json({ error: 'Initial payment cannot exceed the total order amount.' });
      return;
    }
    if (payAmt > 0) {
      if (!initial_payment_method || !VALID_PAYMENT_METHODS.includes(initial_payment_method)) {
        res.status(400).json({ error: 'Please select a valid payment method (Cash, GCash, or Maya).' });
        return;
      }
      if (initial_payment_method === 'GCash' && !/^\d{13}$/.test((initial_reference_number ?? '').trim())) {
        res.status(400).json({ error: 'Enter the 13-digit GCash reference number.' });
        return;
      }
    }

    const orderId = db.nextIds.order++;
    const orderNumber = `O-${String(orderId).padStart(3, '0')}`;
    const timestamp = order_date ? new Date(order_date).toISOString() : new Date().toISOString();

    const newOrder = {
      order_id: orderId,
      order_number: orderNumber,
      customer_id: customer.customer_id,
      created_by: req.session!.user_id,
      order_date: timestamp,
      laundry_type,
      service_type,
      laundry_weight: Math.round(weight * 100) / 100,
      unit_rate: matchedRate.rate_per_kg,
      total_amount: totalAmount,
      order_status: 'Received' as OrderStatus,
      notes: (notes ?? '').trim(),
    };

    db.laundry_orders.push(newOrder);
    db.order_status_history.push({
      status_id: db.nextIds.statusHistory++,
      order_id: orderId,
      updated_by: req.session!.user_id,
      updated_by_name: req.session!.full_name,
      previous_status: null,
      new_status: 'Received',
      update_date: timestamp,
    });

    if (payAmt > 0 && initial_payment_method) {
      const paymentStatus: PaymentStatus = payAmt >= totalAmount ? 'Fully Paid' : 'Partially Paid';
      db.payments.push({
        payment_id: db.nextIds.payment++,
        order_id: orderId,
        recorded_by: req.session!.user_id,
        payment_amount: Math.round(payAmt * 100) / 100,
        payment_date: new Date().toISOString(),
        payment_method: initial_payment_method,
        reference_number: (initial_reference_number ?? '').trim(),
        payment_status: paymentStatus,
      });
    }

    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'CREATE_ORDER',
      'laundry_orders',
      orderNumber,
      `Created order ${orderNumber} for ${customer.customer_name} (${weight} kg ${laundry_type}, ₱${totalAmount.toFixed(2)}).`,
    );
    saveDb(db);
    res.status(201).json({ order: hydrateOrder(db, newOrder, true) });
  });

  app.patch('/api/orders/:orderId/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const orderId = Number(req.params.orderId);
    const { new_status } = req.body as { new_status?: OrderStatus };

    if (!new_status || !VALID_ORDER_STATUSES.includes(new_status)) {
      res.status(400).json({ error: 'Invalid laundry order status selected.' });
      return;
    }

    const db = loadDb();
    const order = db.laundry_orders.find((o) => o.order_id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Laundry order not found.' });
      return;
    }

    if (order.order_status === new_status) {
      res.json({ order: hydrateOrder(db, order, true) });
      return;
    }

    // State Machine rule (Section 4.6): Released requires payment_status = Fully Paid (unless Owner overrides, or remind staff)
    const { remaining_balance } = computeOrderFinancials(db, order);
    if (new_status === 'Released' && remaining_balance > 0) {
      res.status(400).json({
        error: `Order ${order.order_number} still has an unpaid balance of ₱${remaining_balance.toFixed(2)}. Record full payment before releasing.`,
      });
      return;
    }

    const previousStatus = order.order_status;
    order.order_status = new_status;
    db.order_status_history.push({
      status_id: db.nextIds.statusHistory++,
      order_id: order.order_id,
      updated_by: req.session!.user_id,
      updated_by_name: req.session!.full_name,
      previous_status: previousStatus,
      new_status,
      update_date: new Date().toISOString(),
    });

    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'UPDATE_ORDER_STATUS',
      'laundry_orders',
      order.order_number,
      `Status changed from ${previousStatus} to ${new_status}.`,
    );
    saveDb(db);
    res.json({ order: hydrateOrder(db, order, true) });
  });

  // Payments & Receipts (FR-06, UC-05, UC-06)
  app.get('/api/payments', requireAuth, (_req, res) => {
    const db = loadDb();
    const payments = db.payments
      .map((p) => {
        const order = db.laundry_orders.find((o) => o.order_id === p.order_id);
        const customer = order ? db.customers.find((c) => c.customer_id === order.customer_id) : undefined;
        const recorder = db.users.find((u) => u.user_id === p.recorded_by);
        return {
          ...p,
          order_number: order?.order_number ?? `#${p.order_id}`,
          customer_name: customer?.customer_name ?? 'Unknown',
          recorded_by_name: recorder?.full_name ?? 'Raynaldo Rivera',
        };
      })
      .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

    res.json({ payments });
  });

  app.post('/api/payments', requireAuth, (req: AuthenticatedRequest, res) => {
    const { order_id, payment_amount, payment_method, reference_number } = req.body as {
      order_id?: number;
      payment_amount?: number;
      payment_method?: PaymentMethod;
      reference_number?: string;
    };

    const db = loadDb();
    const order = db.laundry_orders.find((o) => o.order_id === Number(order_id));
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const { remaining_balance } = computeOrderFinancials(db, order);
    if (remaining_balance <= 0) {
      res.status(400).json({ error: 'Order is already fully paid.' });
      return;
    }

    const amount = Math.round(Number(payment_amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Invalid payment amount. Must be greater than ₱0.00.' });
      return;
    }
    if (amount > remaining_balance) {
      res.status(400).json({
        error: `Amount cannot exceed the balance due (₱${remaining_balance.toFixed(2)}).`,
      });
      return;
    }

    if (!payment_method || !VALID_PAYMENT_METHODS.includes(payment_method)) {
      res.status(400).json({ error: 'Select a valid payment method (Cash, GCash, or Maya).' });
      return;
    }

    const cleanRef = (reference_number ?? '').trim();
    if (payment_method === 'GCash' && !/^\d{13}$/.test(cleanRef)) {
      res.status(400).json({ error: 'Enter the 13-digit GCash reference number.' });
      return;
    }

    const newRemaining = Math.round((remaining_balance - amount) * 100) / 100;
    const status: PaymentStatus = newRemaining === 0 ? 'Fully Paid' : 'Partially Paid';

    const payment = {
      payment_id: db.nextIds.payment++,
      order_id: order.order_id,
      recorded_by: req.session!.user_id,
      payment_amount: amount,
      payment_date: new Date().toISOString(),
      payment_method,
      reference_number: cleanRef,
      payment_status: status,
    };

    db.payments.push(payment);
    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'RECORD_PAYMENT',
      'payments',
      `PAY-${payment.payment_id}`,
      `Recorded ₱${amount.toFixed(2)} via ${payment_method} for ${order.order_number} (${status}).`,
    );
    saveDb(db);

    res.status(201).json({
      payment,
      order: hydrateOrder(db, order, true),
    });
  });

  // Sales Reports (FR-07, UC-07 — Owner Only)
  app.get('/api/reports/sales', requireAuth, requireOwner, (req, res) => {
    const periodParam = typeof req.query.period === 'string' ? req.query.period : 'Weekly';
    const period: 'Daily' | 'Weekly' | 'Monthly' =
      periodParam === 'Daily' || periodParam === 'Monthly' ? periodParam : 'Weekly';

    const db = loadDb();
    const now = new Date();
    const endDate = new Date(now);
    endDate.setHours(23, 59, 59, 999);

    const startDate = new Date(now);
    if (period === 'Daily') {
      startDate.setHours(0, 0, 0, 0);
    } else if (period === 'Weekly') {
      startDate.setDate(now.getDate() - 6);
      startDate.setHours(0, 0, 0, 0);
    } else {
      startDate.setDate(now.getDate() - 29);
      startDate.setHours(0, 0, 0, 0);
    }

    const startMs = startDate.getTime();
    const endMs = endDate.getTime();

    const periodOrders = db.laundry_orders.filter((o) => {
      const t = new Date(o.order_date).getTime();
      return t >= startMs && t <= endMs;
    });

    const periodPayments = db.payments.filter((p) => {
      const t = new Date(p.payment_date).getTime();
      return t >= startMs && t <= endMs;
    });

    const byMethod = { Cash: 0, GCash: 0, Maya: 0 };
    for (const p of periodPayments) {
      byMethod[p.payment_method] = Math.round((byMethod[p.payment_method] + p.payment_amount) * 100) / 100;
    }

    const totalCollected =
      Math.round(periodPayments.reduce((sum, p) => sum + p.payment_amount, 0) * 100) / 100;
    const totalOrderValue =
      Math.round(periodOrders.reduce((sum, o) => sum + o.total_amount, 0) * 100) / 100;
    const totalOutstanding =
      Math.round(
        db.laundry_orders.reduce((sum, o) => sum + computeOrderFinancials(db, o).remaining_balance, 0) *
          100,
      ) / 100;

    const serviceMap = new Map<string, { service_type: string; orders: number; revenue: number }>();
    for (const o of periodOrders) {
      const prev = serviceMap.get(o.service_type) ?? {
        service_type: o.service_type,
        orders: 0,
        revenue: 0,
      };
      prev.orders += 1;
      prev.revenue = Math.round((prev.revenue + o.total_amount) * 100) / 100;
      serviceMap.set(o.service_type, prev);
    }

    // Build daily buckets
    const daysCount = period === 'Daily' ? 1 : period === 'Weekly' ? 7 : 30;
    const dailyBreakdown: SalesReportData['daily_breakdown'] = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const isoDay = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
      const dayCollected = periodPayments
        .filter((p) => p.payment_date.slice(0, 10) === isoDay)
        .reduce((sum, p) => sum + p.payment_amount, 0);
      const dayOrders = periodOrders.filter((o) => o.order_date.slice(0, 10) === isoDay).length;
      dailyBreakdown.push({
        date: isoDay,
        label,
        collected: Math.round(dayCollected * 100) / 100,
        orders: dayOrders,
      });
    }

    const transactions = periodPayments
      .map((p) => {
        const order = db.laundry_orders.find((o) => o.order_id === p.order_id);
        const customer = order ? db.customers.find((c) => c.customer_id === order.customer_id) : undefined;
        const recorder = db.users.find((u) => u.user_id === p.recorded_by);
        return {
          payment_id: p.payment_id,
          order_number: order?.order_number ?? `#${p.order_id}`,
          customer_name: customer?.customer_name ?? 'Customer',
          payment_amount: p.payment_amount,
          payment_method: p.payment_method,
          payment_status: p.payment_status,
          payment_date: p.payment_date,
          recorded_by_name: recorder?.full_name ?? 'Raynaldo Rivera',
        };
      })
      .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime());

    const report: SalesReportData = {
      period,
      start_date: startDate.toISOString().slice(0, 10),
      end_date: endDate.toISOString().slice(0, 10),
      total_payments_collected: totalCollected,
      total_orders: periodOrders.length,
      total_order_value: totalOrderValue,
      total_outstanding_balance: totalOutstanding,
      by_method: byMethod,
      by_service: Array.from(serviceMap.values()),
      daily_breakdown: dailyBreakdown,
      transactions,
    };

    res.json({ report });
  });

  // Dashboard Summary (Owner & Staff)
  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const todayIso = new Date().toISOString().slice(0, 10);

    const allOrders = db.laundry_orders.map((o) => hydrateOrder(db, o, false));
    const todayPayments = db.payments
      .filter((p) => p.payment_date.slice(0, 10) === todayIso)
      .reduce((sum, p) => sum + p.payment_amount, 0);
    const todayOrdersCount = allOrders.filter((o) => o.order_date.slice(0, 10) === todayIso).length;

    const activeOrders = allOrders.filter((o) => o.order_status !== 'Released');
    const readyForPickupCount = allOrders.filter((o) => o.order_status === 'Ready for Pickup').length;
    const unpaidBalanceTotal = allOrders.reduce((sum, o) => sum + o.remaining_balance, 0);
    const unpaidOrdersCount = allOrders.filter((o) => o.remaining_balance > 0).length;

    // 7-day activity chart
    const weekChart: Array<{ label: string; collected: number; orders: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-PH', { weekday: 'short' });
      const collected = db.payments
        .filter((p) => p.payment_date.slice(0, 10) === dayKey)
        .reduce((sum, p) => sum + p.payment_amount, 0);
      const orders = allOrders.filter((o) => o.order_date.slice(0, 10) === dayKey).length;
      weekChart.push({
        label,
        collected: Math.round(collected * 100) / 100,
        orders,
      });
    }

    res.json({
      summary: {
        sales_today: Math.round(todayPayments * 100) / 100,
        orders_today: todayOrdersCount,
        active_queue_count: activeOrders.length,
        ready_for_pickup_count: readyForPickupCount,
        total_customers: db.customers.length,
        unpaid_balance_total: Math.round(unpaidBalanceTotal * 100) / 100,
        unpaid_orders_count: unpaidOrdersCount,
        role: req.session!.user_role,
      },
      active_orders: activeOrders
        .sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime())
        .slice(0, 10),
      week_chart: weekChart,
    });
  });

  // =========================================================================
  // OWNER ADMIN ROUTES (UC-08: User Accounts, Audit Trail, Database Backup)
  // =========================================================================

  app.get('/api/admin/users', requireAuth, requireOwner, (_req, res) => {
    const db = loadDb();
    res.json({ users: db.users.map(sanitizeUser) });
  });

  app.post('/api/admin/users', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const { username, full_name, password, user_role } = req.body as {
      username?: string;
      full_name?: string;
      password?: string;
      user_role?: UserRole;
    };

    const cleanUsername = (username ?? '').trim().toLowerCase();
    const cleanName = (full_name ?? '').trim();
    const role: UserRole = user_role === 'Owner' ? 'Owner' : 'Staff';

    if (!/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
      res.status(400).json({ error: 'Username must be 3–30 letters, numbers, dots, or underscores.' });
      return;
    }
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const db = loadDb();
    if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ error: `Username '${cleanUsername}' is already taken.` });
      return;
    }

    const newUser = {
      user_id: db.nextIds.user++,
      username: cleanUsername,
      full_name: cleanName,
      password_hash: hashPassword(password),
      user_role: role,
      account_status: 'Active' as const,
      failed_attempts: 0,
      is_locked: false,
      created_at: new Date().toISOString(),
    };

    db.users.push(newUser);
    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'CREATE_USER',
      'users',
      newUser.username,
      `Created ${role} account for ${cleanName}.`,
    );
    saveDb(db);
    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/admin/users/:userId', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const userId = Number(req.params.userId);
    const { full_name, user_role, account_status, unlock, new_password } = req.body as {
      full_name?: string;
      user_role?: UserRole;
      account_status?: 'Active' | 'Inactive';
      unlock?: boolean;
      new_password?: string;
    };

    const db = loadDb();
    const user = db.users.find((u) => u.user_id === userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    if (user.user_id === req.session!.user_id && account_status === 'Inactive') {
      res.status(400).json({ error: 'You cannot deactivate your own currently signed-in account.' });
      return;
    }

    if (typeof full_name === 'string' && full_name.trim().length >= 2) {
      user.full_name = full_name.trim();
    }
    if (user_role === 'Owner' || user_role === 'Staff') {
      user.user_role = user_role;
    }
    if (account_status === 'Active' || account_status === 'Inactive') {
      user.account_status = account_status;
      if (account_status === 'Inactive') {
        revokeUserSessions(user.user_id);
      }
    }
    if (unlock) {
      user.is_locked = false;
      user.failed_attempts = 0;
    }
    if (typeof new_password === 'string' && new_password.length > 0) {
      if (new_password.length < 8) {
        res.status(400).json({ error: 'Reset password must be at least 8 characters.' });
        return;
      }
      user.password_hash = hashPassword(new_password);
      user.is_locked = false;
      user.failed_attempts = 0;
    }

    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'UPDATE_USER',
      'users',
      user.username,
      `Updated user account '${user.username}' (${user.user_role}, ${user.account_status}).`,
    );
    saveDb(db);
    res.json({ user: sanitizeUser(user) });
  });

  app.get('/api/admin/audit-logs', requireAuth, requireOwner, (_req, res) => {
    const db = loadDb();
    res.json({ logs: db.audit_logs.slice(0, 100) });
  });

  // Backups (FR-08, UC-08)
  app.get('/api/admin/backups', requireAuth, requireOwner, (_req, res) => {
    res.json({ backups: listBackups() });
  });

  app.post('/api/admin/backups', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const db = loadDb();
    const { summary } = createBackupSnapshot(req.session!.full_name);
    appendAuditLog(
      db,
      { user_id: req.session!.user_id, username: req.session!.username },
      'CREATE_BACKUP',
      'database',
      summary.backup_id,
      `Created database backup ${summary.filename} (${summary.counts.customers} customers, ${summary.counts.orders} orders).`,
    );
    saveDb(db);
    res.status(201).json({ backup: summary });
  });

  app.get('/api/admin/backups/:filename/download', requireAuth, requireOwner, (req, res) => {
    const filename = path.basename(req.params.filename);
    const data = readBackupByFilename(filename);
    if (!data) {
      res.status(404).json({ error: 'Backup file not found.' });
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(data, null, 2));
  });

  app.post('/api/admin/backups/restore', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const { filename, snapshot } = req.body as {
      filename?: string;
      snapshot?: { data?: unknown };
    };

    let candidateData: unknown = null;
    let sourceLabel = 'uploaded JSON file';

    if (filename) {
      const loaded = readBackupByFilename(filename);
      if (!loaded) {
        res.status(404).json({ error: 'Selected backup file not found.' });
        return;
      }
      candidateData = loaded.data;
      sourceLabel = filename;
    } else if (snapshot) {
      candidateData = snapshot.data ?? snapshot;
    }

    if (!validateRestoredState(candidateData)) {
      res.status(400).json({ error: 'Invalid backup file format. Cannot restore database.' });
      return;
    }

    // Preserve active Owner credentials if restored snapshot lacks users
    const currentDb = loadDb();
    if (candidateData.users.length === 0) {
      candidateData.users = currentDb.users;
    }

    appendAuditLog(
      candidateData,
      { user_id: req.session!.user_id, username: req.session!.username },
      'RESTORE_BACKUP',
      'database',
      sourceLabel,
      `Restored database records from ${sourceLabel}.`,
    );
    saveDb(candidateData);

    res.json({
      ok: true,
      restored_counts: {
        customers: candidateData.customers.length,
        orders: candidateData.laundry_orders.length,
        payments: candidateData.payments.length,
      },
    });
  });

  // =========================================================================
  // VITE / STATIC SERVING
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Your LaundREY Buddy server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
