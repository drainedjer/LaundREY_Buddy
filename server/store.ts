import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountStatus,
  AuditLog,
  BackupSummary,
  Customer,
  LaundryOrder,
  LaundryType,
  OrderStatus,
  OrderStatusHistoryItem,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  PublicUser,
  ServiceRate,
  ServiceType,
  UserRole,
} from '../src/types.ts';
import { hashPassword } from './auth.ts';

export interface StoredUser {
  user_id: number;
  username: string;
  full_name: string;
  password_hash: string;
  user_role: UserRole;
  account_status: AccountStatus;
  failed_attempts: number;
  is_locked: boolean;
  created_at: string;
}

export interface StoredLaundryOrder {
  order_id: number;
  order_number: string;
  customer_id: number;
  created_by: number;
  order_date: string;
  laundry_type: LaundryType;
  service_type: ServiceType;
  laundry_weight: number;
  unit_rate: number;
  total_amount: number;
  order_status: OrderStatus;
  notes: string;
}

export interface StoredPayment {
  payment_id: number;
  order_id: number;
  recorded_by: number;
  payment_amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_number: string;
  payment_status: PaymentStatus;
}

export interface DatabaseState {
  version: number;
  nextIds: {
    user: number;
    customer: number;
    order: number;
    payment: number;
    statusHistory: number;
    rate: number;
    audit: number;
  };
  users: StoredUser[];
  customers: Customer[];
  service_rates: ServiceRate[];
  laundry_orders: StoredLaundryOrder[];
  payments: StoredPayment[];
  order_status_history: OrderStatusHistoryItem[];
  audit_logs: AuditLog[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'laundrey_buddy.json');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function daysAgoIso(days: number, hour = 10, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function daysAgoDate(days: number): string {
  return daysAgoIso(days).slice(0, 10);
}

function createInitialState(): DatabaseState {
  const initialUsers: StoredUser[] = [];

  // If OWNER_INITIAL_PASSWORD is configured in environment secrets, provision Owner immediately
  const envOwnerPassword = process.env.OWNER_INITIAL_PASSWORD?.trim();
  if (envOwnerPassword) {
    initialUsers.push({
      user_id: 1,
      username: 'owner',
      full_name: 'Raynaldo Rivera',
      password_hash: hashPassword(envOwnerPassword),
      user_role: 'Owner',
      account_status: 'Active',
      failed_attempts: 0,
      is_locked: false,
      created_at: daysAgoIso(30, 7, 0),
    });
  }

  const serviceRates: ServiceRate[] = [
    {
      rate_id: 1,
      service_type: 'Wash & Dry',
      laundry_type: 'Regular Clothes',
      rate_per_kg: 35,
      min_weight_kg: 3,
      description: 'Standard wash and tumble dry for everyday clothing',
    },
    {
      rate_id: 2,
      service_type: 'Wash, Dry & Fold',
      laundry_type: 'Regular Clothes',
      rate_per_kg: 45,
      min_weight_kg: 3,
      description: 'Full wash, dry, and neatly folded packaging',
    },
    {
      rate_id: 3,
      service_type: 'Wash Only',
      laundry_type: 'Regular Clothes',
      rate_per_kg: 25,
      min_weight_kg: 3,
      description: 'Machine wash and spin cycle only',
    },
    {
      rate_id: 4,
      service_type: 'Dry Only',
      laundry_type: 'Regular Clothes',
      rate_per_kg: 25,
      min_weight_kg: 3,
      description: 'Tumble dry cycle for pre-washed laundry',
    },
    {
      rate_id: 5,
      service_type: 'Comforter / Heavy Wash',
      laundry_type: 'Comforter',
      rate_per_kg: 80,
      min_weight_kg: 1,
      description: 'Heavy-duty cycle for comforters, thick blankets, and duvets',
    },
    {
      rate_id: 6,
      service_type: 'Wash, Dry & Fold',
      laundry_type: 'Blankets',
      rate_per_kg: 65,
      min_weight_kg: 2,
      description: 'Gentle bulk wash, dry, and fold for blankets',
    },
    {
      rate_id: 7,
      service_type: 'Wash, Dry & Fold',
      laundry_type: 'Towels',
      rate_per_kg: 50,
      min_weight_kg: 2,
      description: 'Sanitized wash and dry for bath and hand towels',
    },
    {
      rate_id: 8,
      service_type: 'Wash & Dry',
      laundry_type: 'Curtains',
      rate_per_kg: 55,
      min_weight_kg: 2,
      description: 'Careful wash and dry for curtains and drapes',
    },
    {
      rate_id: 9,
      service_type: 'Wash, Dry & Fold',
      laundry_type: 'Pillowcases',
      rate_per_kg: 45,
      min_weight_kg: 2,
      description: 'Wash, dry, and fold for bedsheets and pillowcases',
    },
    {
      rate_id: 10,
      service_type: 'Press / Iron',
      laundry_type: 'Special Request',
      rate_per_kg: 60,
      min_weight_kg: 1,
      description: 'Steam press and special garment care',
    },
  ];

  const customers: Customer[] = [
    {
      customer_id: 1,
      customer_code: 'C001',
      customer_name: 'Juan Dela Cruz',
      contact_number: '09171234567',
      address: 'Purok 4, Talaibon, Ibaan, Batangas',
      date_registered: daysAgoDate(22),
    },
    {
      customer_id: 2,
      customer_code: 'C002',
      customer_name: 'Maria Tejada',
      contact_number: '09181234567',
      address: 'Brgy. Poblacion, Ibaan, Batangas',
      date_registered: daysAgoDate(18),
    },
    {
      customer_id: 3,
      customer_code: 'C003',
      customer_name: 'Elena Mendoza',
      contact_number: '09274561234',
      address: 'San Agustin, Ibaan, Batangas',
      date_registered: daysAgoDate(12),
    },
    {
      customer_id: 4,
      customer_code: 'C004',
      customer_name: 'Carlo Bautista',
      contact_number: '09398765432',
      address: 'Talaibon, Ibaan, Batangas',
      date_registered: daysAgoDate(7),
    },
    {
      customer_id: 5,
      customer_code: 'C005',
      customer_name: 'Rosario Ilagan',
      contact_number: '09152223344',
      address: 'Coliat, Ibaan, Batangas',
      date_registered: daysAgoDate(3),
    },
  ];

  const laundryOrders: StoredLaundryOrder[] = [
    {
      order_id: 1,
      order_number: 'O-001',
      customer_id: 1,
      created_by: 1,
      order_date: daysAgoIso(3, 8, 30),
      laundry_type: 'Regular Clothes',
      service_type: 'Wash & Dry',
      laundry_weight: 5,
      unit_rate: 35,
      total_amount: 175,
      order_status: 'Released',
      notes: 'Separate white uniforms from colored shirts',
    },
    {
      order_id: 2,
      order_number: 'O-002',
      customer_id: 2,
      created_by: 1,
      order_date: daysAgoIso(2, 9, 15),
      laundry_type: 'Comforter',
      service_type: 'Comforter / Heavy Wash',
      laundry_weight: 3.5,
      unit_rate: 80,
      total_amount: 280,
      order_status: 'Ready for Pickup',
      notes: 'Queen-size floral comforter, extra fabric conditioner',
    },
    {
      order_id: 3,
      order_number: 'O-003',
      customer_id: 3,
      created_by: 1,
      order_date: daysAgoIso(1, 13, 45),
      laundry_type: 'Regular Clothes',
      service_type: 'Wash, Dry & Fold',
      laundry_weight: 6.2,
      unit_rate: 45,
      total_amount: 279,
      order_status: 'Drying',
      notes: 'Fold neatly for weekly family laundry',
    },
    {
      order_id: 4,
      order_number: 'O-004',
      customer_id: 4,
      created_by: 1,
      order_date: daysAgoIso(0, 8, 20),
      laundry_type: 'Towels',
      service_type: 'Wash, Dry & Fold',
      laundry_weight: 4.5,
      unit_rate: 50,
      total_amount: 225,
      order_status: 'Washing',
      notes: 'Warm water cycle requested',
    },
    {
      order_id: 5,
      order_number: 'O-005',
      customer_id: 5,
      created_by: 1,
      order_date: daysAgoIso(0, 10, 10),
      laundry_type: 'Curtains',
      service_type: 'Wash & Dry',
      laundry_weight: 4,
      unit_rate: 55,
      total_amount: 220,
      order_status: 'Received',
      notes: 'Living room sheer and blackout curtains (4 panels)',
    },
    {
      order_id: 6,
      order_number: 'O-006',
      customer_id: 1,
      created_by: 1,
      order_date: daysAgoIso(0, 11, 5),
      laundry_type: 'Blankets',
      service_type: 'Wash, Dry & Fold',
      laundry_weight: 3,
      unit_rate: 65,
      total_amount: 195,
      order_status: 'Ready for Pickup',
      notes: 'Customer will pick up before 5:00 PM',
    },
  ];

  const payments: StoredPayment[] = [
    {
      payment_id: 1,
      order_id: 1,
      recorded_by: 1,
      payment_amount: 175,
      payment_date: daysAgoIso(3, 16, 15),
      payment_method: 'Cash',
      reference_number: '',
      payment_status: 'Fully Paid',
    },
    {
      payment_id: 2,
      order_id: 2,
      recorded_by: 1,
      payment_amount: 150,
      payment_date: daysAgoIso(2, 9, 20),
      payment_method: 'GCash',
      reference_number: '9024817362514',
      payment_status: 'Partially Paid',
    },
    {
      payment_id: 3,
      order_id: 3,
      recorded_by: 1,
      payment_amount: 279,
      payment_date: daysAgoIso(1, 13, 50),
      payment_method: 'Maya',
      reference_number: 'MY-88412093',
      payment_status: 'Fully Paid',
    },
    {
      payment_id: 4,
      order_id: 6,
      recorded_by: 1,
      payment_amount: 100,
      payment_date: daysAgoIso(0, 11, 10),
      payment_method: 'Cash',
      reference_number: '',
      payment_status: 'Partially Paid',
    },
  ];

  const statusHistory: OrderStatusHistoryItem[] = [
    {
      status_id: 1,
      order_id: 1,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(3, 8, 30),
    },
    {
      status_id: 2,
      order_id: 1,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Received',
      new_status: 'Washing',
      update_date: daysAgoIso(3, 9, 15),
    },
    {
      status_id: 3,
      order_id: 1,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Washing',
      new_status: 'Drying',
      update_date: daysAgoIso(3, 11, 0),
    },
    {
      status_id: 4,
      order_id: 1,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Drying',
      new_status: 'Ready for Pickup',
      update_date: daysAgoIso(3, 13, 30),
    },
    {
      status_id: 5,
      order_id: 1,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Ready for Pickup',
      new_status: 'Released',
      update_date: daysAgoIso(3, 16, 15),
    },
    {
      status_id: 6,
      order_id: 2,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(2, 9, 15),
    },
    {
      status_id: 7,
      order_id: 2,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Received',
      new_status: 'Washing',
      update_date: daysAgoIso(2, 10, 0),
    },
    {
      status_id: 8,
      order_id: 2,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Washing',
      new_status: 'Drying',
      update_date: daysAgoIso(2, 12, 0),
    },
    {
      status_id: 9,
      order_id: 2,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Drying',
      new_status: 'Ready for Pickup',
      update_date: daysAgoIso(2, 14, 30),
    },
    {
      status_id: 10,
      order_id: 3,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(1, 13, 45),
    },
    {
      status_id: 11,
      order_id: 3,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Received',
      new_status: 'Washing',
      update_date: daysAgoIso(1, 14, 20),
    },
    {
      status_id: 12,
      order_id: 3,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Washing',
      new_status: 'Drying',
      update_date: daysAgoIso(0, 8, 5),
    },
    {
      status_id: 13,
      order_id: 4,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(0, 8, 20),
    },
    {
      status_id: 14,
      order_id: 4,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Received',
      new_status: 'Washing',
      update_date: daysAgoIso(0, 9, 0),
    },
    {
      status_id: 15,
      order_id: 5,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(0, 10, 10),
    },
    {
      status_id: 16,
      order_id: 6,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: null,
      new_status: 'Received',
      update_date: daysAgoIso(0, 11, 5),
    },
    {
      status_id: 17,
      order_id: 6,
      updated_by: 1,
      updated_by_name: 'Raynaldo Rivera',
      previous_status: 'Received',
      new_status: 'Ready for Pickup',
      update_date: daysAgoIso(0, 14, 50),
    },
  ];

  return {
    version: 1,
    nextIds: {
      user: initialUsers.length + 1,
      customer: customers.length + 1,
      order: laundryOrders.length + 1,
      payment: payments.length + 1,
      statusHistory: statusHistory.length + 1,
      rate: serviceRates.length + 1,
      audit: 2,
    },
    users: initialUsers,
    customers,
    service_rates: serviceRates,
    laundry_orders: laundryOrders,
    payments,
    order_status_history: statusHistory,
    audit_logs: [
      {
        log_id: 1,
        user_id: 1,
        username: 'system',
        action: 'SYSTEM_INIT',
        entity_type: 'database',
        entity_id: 'init',
        details: 'Initialized Your LaundREY Buddy database with baseline service rates and records.',
        timestamp: daysAgoIso(3, 7, 0),
      },
    ],
  };
}

let cachedState: DatabaseState | null = null;

export function loadDb(): DatabaseState {
  ensureDirectories();
  if (!cachedState) {
    if (fs.existsSync(DB_FILE)) {
      try {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        cachedState = JSON.parse(raw) as DatabaseState;
      } catch {
        cachedState = createInitialState();
        saveDb(cachedState);
      }
    } else {
      cachedState = createInitialState();
      saveDb(cachedState);
    }
  }

  // Enforce OWNER_INITIAL_PASSWORD override if configured in environment
  const envOwnerPassword = process.env.OWNER_INITIAL_PASSWORD?.trim();
  if (envOwnerPassword) {
    const existingOwner = cachedState.users.find((u) => u.user_role === 'Owner');
    if (!existingOwner) {
      const ownerUser: StoredUser = {
        user_id: cachedState.nextIds.user++,
        username: 'owner',
        full_name: 'Raynaldo Rivera',
        password_hash: hashPassword(envOwnerPassword),
        user_role: 'Owner',
        account_status: 'Active',
        failed_attempts: 0,
        is_locked: false,
        created_at: new Date().toISOString(),
      };
      cachedState.users.unshift(ownerUser);
      saveDb(cachedState);
    }
  }

  return cachedState;
}

export function saveDb(state: DatabaseState): void {
  ensureDirectories();
  cachedState = state;
  const tempPath = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_FILE);
}

export function sanitizeUser(user: StoredUser): PublicUser {
  return {
    user_id: user.user_id,
    username: user.username,
    full_name: user.full_name,
    user_role: user.user_role,
    account_status: user.account_status,
    failed_attempts: user.failed_attempts,
    is_locked: user.is_locked,
    created_at: user.created_at,
  };
}

export function appendAuditLog(
  state: DatabaseState,
  user: { user_id: number; username: string },
  action: string,
  entityType: string,
  entityId: string,
  details: string,
): void {
  state.audit_logs.unshift({
    log_id: state.nextIds.audit++,
    user_id: user.user_id,
    username: user.username,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
    timestamp: new Date().toISOString(),
  });
  if (state.audit_logs.length > 500) {
    state.audit_logs = state.audit_logs.slice(0, 500);
  }
}

export function computeOrderFinancials(
  state: DatabaseState,
  order: StoredLaundryOrder,
): { amount_paid: number; remaining_balance: number; payment_status: PaymentStatus } {
  const orderPayments = state.payments.filter((p) => p.order_id === order.order_id);
  const rawPaid = orderPayments.reduce((acc, p) => acc + Number(p.payment_amount), 0);
  const amount_paid = Math.round(rawPaid * 100) / 100;
  const total = Math.round(Number(order.total_amount) * 100) / 100;
  const remaining_balance = Math.max(0, Math.round((total - amount_paid) * 100) / 100);
  let payment_status: PaymentStatus = 'Unpaid';
  if (amount_paid > 0 && remaining_balance === 0) {
    payment_status = 'Fully Paid';
  } else if (amount_paid > 0 && remaining_balance > 0) {
    payment_status = 'Partially Paid';
  }
  return { amount_paid, remaining_balance, payment_status };
}

export function hydrateOrder(state: DatabaseState, order: StoredLaundryOrder, includeChildren = false): LaundryOrder {
  const customer = state.customers.find((c) => c.customer_id === order.customer_id);
  const creator = state.users.find((u) => u.user_id === order.created_by);
  const { amount_paid, remaining_balance, payment_status } = computeOrderFinancials(state, order);

  const result: LaundryOrder = {
    order_id: order.order_id,
    order_number: order.order_number,
    customer_id: order.customer_id,
    customer_name: customer?.customer_name ?? 'Walk-in Customer',
    customer_code: customer?.customer_code ?? `C${String(order.customer_id).padStart(3, '0')}`,
    contact_number: customer?.contact_number ?? '',
    created_by: order.created_by,
    created_by_name: creator?.full_name ?? 'Raynaldo Rivera',
    order_date: order.order_date,
    laundry_type: order.laundry_type,
    service_type: order.service_type,
    laundry_weight: order.laundry_weight,
    unit_rate: order.unit_rate,
    total_amount: order.total_amount,
    amount_paid,
    remaining_balance,
    payment_status,
    order_status: order.order_status,
    notes: order.notes,
  };

  if (includeChildren) {
    result.payments = state.payments
      .filter((p) => p.order_id === order.order_id)
      .sort((a, b) => new Date(b.payment_date).getTime() - new Date(a.payment_date).getTime())
      .map((p): PaymentRecord => {
        const recorder = state.users.find((u) => u.user_id === p.recorded_by);
        return {
          payment_id: p.payment_id,
          order_id: p.order_id,
          recorded_by: p.recorded_by,
          recorded_by_name: recorder?.full_name ?? 'Raynaldo Rivera',
          payment_amount: p.payment_amount,
          payment_date: p.payment_date,
          payment_method: p.payment_method,
          reference_number: p.reference_number,
          payment_status: p.payment_status,
        };
      });

    result.status_history = state.order_status_history
      .filter((h) => h.order_id === order.order_id)
      .sort((a, b) => new Date(a.update_date).getTime() - new Date(b.update_date).getTime());
  }

  return result;
}

export function createBackupSnapshot(createdBy: string): { summary: BackupSummary; payload: unknown } {
  ensureDirectories();
  const state = loadDb();
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const backupId = `bkp-${stamp}`;
  const filename = `laundrey-buddy-backup-${stamp}.json`;

  const payload = {
    meta: {
      system: 'Your LaundREY Buddy Management System',
      backup_id: backupId,
      created_at: now.toISOString(),
      created_by: createdBy,
      version: state.version,
    },
    data: state,
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  fs.writeFileSync(path.join(BACKUPS_DIR, filename), jsonStr, 'utf8');

  const summary: BackupSummary = {
    backup_id: backupId,
    filename,
    created_at: now.toISOString(),
    created_by: createdBy,
    counts: {
      customers: state.customers.length,
      orders: state.laundry_orders.length,
      payments: state.payments.length,
      users: state.users.length,
    },
    size_bytes: Buffer.byteLength(jsonStr, 'utf8'),
  };

  return { summary, payload };
}

export function listBackups(): BackupSummary[] {
  ensureDirectories();
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.json') && f.startsWith('laundrey-buddy-backup-'))
    .sort()
    .reverse();

  const summaries: BackupSummary[] = [];
  for (const file of files) {
    const fullPath = path.join(BACKUPS_DIR, file);
    if (!fullPath.startsWith(BACKUPS_DIR + path.sep)) continue;
    try {
      const stat = fs.statSync(fullPath);
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
        meta?: { backup_id?: string; created_at?: string; created_by?: string };
        data?: DatabaseState;
      };
      if (parsed.data) {
        summaries.push({
          backup_id: parsed.meta?.backup_id ?? file.replace('.json', ''),
          filename: file,
          created_at: parsed.meta?.created_at ?? stat.mtime.toISOString(),
          created_by: parsed.meta?.created_by ?? 'Owner',
          counts: {
            customers: parsed.data.customers?.length ?? 0,
            orders: parsed.data.laundry_orders?.length ?? 0,
            payments: parsed.data.payments?.length ?? 0,
            users: parsed.data.users?.length ?? 0,
          },
          size_bytes: stat.size,
        });
      }
    } catch {
      // Skip malformed backup file
    }
  }
  return summaries;
}

export function readBackupByFilename(filename: string): { meta?: unknown; data?: DatabaseState } | null {
  ensureDirectories();
  const safeName = path.basename(filename);
  const fullPath = path.resolve(BACKUPS_DIR, safeName);
  if (!fullPath.startsWith(BACKUPS_DIR + path.sep)) {
    return null;
  }
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  return JSON.parse(fs.readFileSync(fullPath, 'utf8')) as { meta?: unknown; data?: DatabaseState };
}

export function validateRestoredState(candidate: unknown): candidate is DatabaseState {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  return (
    Array.isArray(obj.customers) &&
    Array.isArray(obj.laundry_orders) &&
    Array.isArray(obj.payments) &&
    Array.isArray(obj.users) &&
    Array.isArray(obj.order_status_history) &&
    typeof obj.nextIds === 'object' &&
    obj.nextIds !== null
  );
}
