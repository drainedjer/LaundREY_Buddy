import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Printer, Search, UserPlus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatPeso, formatWeight } from '../lib/format';
import type {
  Customer,
  LaundryOrder,
  LaundryType,
  PaymentMethod,
  ServiceRate,
  ServiceType,
} from '../types';
import { ReceiptModal } from './ReceiptModal';

interface NewOrderViewProps {
  onOrderCreated: (order: LaundryOrder) => void;
}

const LAUNDRY_TYPES: LaundryType[] = [
  'Regular Clothes',
  'Comforter',
  'Blankets',
  'Pillowcases',
  'Curtains',
  'Towels',
  'Special Request',
];

const SERVICE_TYPES: ServiceType[] = [
  'Wash & Dry',
  'Wash, Dry & Fold',
  'Wash Only',
  'Dry Only',
  'Comforter / Heavy Wash',
  'Press / Iron',
];

export function NewOrderView({ onOrderCreated }: NewOrderViewProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [rates, setRates] = useState<ServiceRate[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);

  const [laundryType, setLaundryType] = useState<LaundryType>('Regular Clothes');
  const [serviceType, setServiceType] = useState<ServiceType>('Wash & Dry');
  const [weightInput, setWeightInput] = useState('5');
  const [notes, setNotes] = useState('');

  // Optional initial payment
  const [collectNow, setCollectNow] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [gcashRef, setGcashRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdOrder, setCreatedOrder] = useState<LaundryOrder | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<LaundryOrder | null>(null);

  // Add Customer Modal
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newName, setNewName] = useState('');
  const [newContact, setNewContact] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [custModalError, setCustModalError] = useState('');
  const [custSaving, setCustSaving] = useState(false);

  async function loadInitialData() {
    try {
      const [custRes, rateRes] = await Promise.all([
        apiRequest<{ customers: Customer[] }>('/api/customers'),
        apiRequest<{ rates: ServiceRate[] }>('/api/rates'),
      ]);
      setCustomers(custRes.customers);
      setRates(rateRes.rates);
      if (custRes.customers.length > 0 && !selectedCustomerId) {
        setSelectedCustomerId(custRes.customers[0].customer_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers and rates.');
    }
  }

  useEffect(() => {
    void loadInitialData();
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.customer_name.toLowerCase().includes(q) ||
        c.contact_number.includes(q) ||
        c.customer_code.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.customer_id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId],
  );

  const activeRate = useMemo(() => {
    return (
      rates.find((r) => r.service_type === serviceType && r.laundry_type === laundryType) ??
      rates.find((r) => r.service_type === serviceType) ??
      rates[0] ?? {
        rate_id: 0,
        service_type: serviceType,
        laundry_type: laundryType,
        rate_per_kg: 35,
        min_weight_kg: 3,
        description: '',
      }
    );
  }, [rates, serviceType, laundryType]);

  const numericWeight = Number(weightInput) || 0;
  const billableWeight = numericWeight > 0 ? Math.max(numericWeight, activeRate.min_weight_kg) : 0;
  const computedTotal = Math.round(billableWeight * activeRate.rate_per_kg * 100) / 100;

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    setCustModalError('');
    if (newName.trim().length < 2) {
      setCustModalError('Customer name is required (min 2 characters).');
      return;
    }
    if (!/^09\d{9}$/.test(newContact.trim())) {
      setCustModalError('Enter a valid mobile number (09XXXXXXXXX).');
      return;
    }
    setCustSaving(true);
    try {
      const res = await apiRequest<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          customer_name: newName.trim(),
          contact_number: newContact.trim(),
          address: newAddress.trim(),
        }),
      });
      setCustomers((prev) => [res.customer, ...prev]);
      setSelectedCustomerId(res.customer.customer_id);
      setCustomerSearch('');
      setNewName('');
      setNewContact('');
      setNewAddress('');
      setShowAddCustomer(false);
    } catch (err) {
      setCustModalError(err instanceof Error ? err.message : 'Unable to register customer.');
    } finally {
      setCustSaving(false);
    }
  }

  async function handleSubmitOrder(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!selectedCustomerId) {
      setError('Select or register a customer before saving the order.');
      return;
    }
    if (numericWeight <= 0 || numericWeight > 200) {
      setError('Laundry weight must be between 0.1 and 200 kg.');
      return;
    }

    let payAmt = 0;
    if (collectNow) {
      payAmt = Number(paymentAmount);
      if (!Number.isFinite(payAmt) || payAmt <= 0) {
        setError('Enter a valid payment amount greater than ₱0.00.');
        return;
      }
      if (payAmt > computedTotal) {
        setError(`Payment cannot exceed total amount (${formatPeso(computedTotal)}).`);
        return;
      }
      if (paymentMethod === 'GCash' && !/^\d{13}$/.test(gcashRef.trim())) {
        setError('Enter the 13-digit GCash reference number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ order: LaundryOrder }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: selectedCustomerId,
          laundry_type: laundryType,
          service_type: serviceType,
          laundry_weight: numericWeight,
          notes: notes.trim(),
          initial_payment_amount: collectNow ? payAmt : 0,
          initial_payment_method: collectNow ? paymentMethod : undefined,
          initial_reference_number: collectNow ? gcashRef.trim() : undefined,
        }),
      });
      setCreatedOrder(res.order);
      setNotes('');
      setCollectNow(false);
      setPaymentAmount('');
      setGcashRef('');
      onOrderCreated(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create laundry order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {createdOrder && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-display text-sm font-bold text-emerald-900">
                Laundry Order {createdOrder.order_number} Recorded
              </h3>
              <p className="text-xs text-emerald-800 mt-0.5">
                {createdOrder.customer_name} · {createdOrder.laundry_type} ({createdOrder.service_type}) ·{' '}
                <span className="font-mono">{formatWeight(createdOrder.laundry_weight)}</span> · Total{' '}
                <span className="font-mono font-semibold">{formatPeso(createdOrder.total_amount)}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReceiptOrder(createdOrder)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print Claim Stub</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatedOrder(null)}
              className="px-3 py-2 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Form Column */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">New Laundry Order</h2>
              <p className="text-xs text-slate-500">
                Link a customer, weigh items, and auto-calculate charges
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCustomer(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add New Customer</span>
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Select Customer */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              1. Customer Record
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Filter by name, code, or 09..."
                  aria-label="Filter customers"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                value={selectedCustomerId ?? ''}
                onChange={(e) => setSelectedCustomerId(Number(e.target.value) || null)}
                aria-label="Select Customer"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Select customer...</option>
                {filteredCustomers.map((c) => (
                  <option key={c.customer_id} value={c.customer_id}>
                    {c.customer_code} · {c.customer_name} ({c.contact_number})
                  </option>
                ))}
              </select>
            </div>
            {selectedCustomer && (
              <p className="text-xs text-slate-500">
                Selected: <span className="font-semibold text-slate-800">{selectedCustomer.customer_name}</span> ·{' '}
                <span className="font-mono">{selectedCustomer.contact_number}</span> ·{' '}
                {selectedCustomer.address || 'No address recorded'}
              </p>
            )}
          </div>

          {/* Step 2: Laundry Type, Service & Weight */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <p className="text-xs font-semibold text-slate-700">
              2. Laundry Items, Service &amp; Weight
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="laundry-type" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Laundry Type
                </label>
                <select
                  id="laundry-type"
                  value={laundryType}
                  onChange={(e) => setLaundryType(e.target.value as LaundryType)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {LAUNDRY_TYPES.map((lt) => (
                    <option key={lt} value={lt}>
                      {lt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="service-type" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Service Type
                </label>
                <select
                  id="service-type"
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as ServiceType)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {SERVICE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="laundry-weight" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Weight (kg)
                </label>
                <input
                  id="laundry-weight"
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="200"
                  required
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="order-notes" className="block text-xs font-medium text-slate-600 mb-1.5">
                Special Instructions / Notes (optional)
              </label>
              <textarea
                id="order-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Separate white garments, mild detergent, or pickup schedule"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Step 3: Optional Initial Payment */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={collectNow}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setCollectNow(checked);
                  if (checked && !paymentAmount) {
                    setPaymentAmount(String(computedTotal));
                  }
                }}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>Record upfront payment now (full or partial deposit)</span>
            </label>

            {collectNow && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Cash">Cash</option>
                    <option value="GCash">GCash</option>
                    <option value="Maya">Maya</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Amount Paid (PHP)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={computedTotal}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                {paymentMethod === 'GCash' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      GCash Reference No. (13 digits)
                    </label>
                    <input
                      type="text"
                      maxLength={13}
                      value={gcashRef}
                      onChange={(e) => setGcashRef(e.target.value)}
                      placeholder="0000000000000"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Computation Summary Column */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="font-display text-base font-bold text-slate-900 pb-3 border-b border-slate-200">
            Order Cost Summary
          </h3>

          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Service Rate</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {formatPeso(activeRate.rate_per_kg)} / kg
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Actual Weight</dt>
              <dd className="font-mono text-slate-900 tabular-nums">{formatWeight(numericWeight)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Minimum Load Rule</dt>
              <dd className="font-mono text-slate-600 tabular-nums">{activeRate.min_weight_kg} kg min</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Billable Weight</dt>
              <dd className="font-mono font-medium text-slate-900 tabular-nums">
                {formatWeight(billableWeight)}
              </dd>
            </div>
            <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline gap-4">
              <dt className="font-semibold text-slate-900">Total Charge</dt>
              <dd className="font-mono text-2xl font-bold text-blue-700 tabular-nums">
                {formatPeso(computedTotal)}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-500 leading-relaxed">
            Initial status will be set to <span className="font-semibold text-slate-700">Received</span>{' '}
            with an automatically generated Order ID.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? 'Saving Order...' : 'Save Laundry Order'}
          </button>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            Data Privacy Notice (RA 10173): Customer contact information is collected solely for
            laundry transaction tracking and pickup notification.
          </p>
        </aside>
      </form>

      {/* Quick Add Customer Modal */}
      {showAddCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Register New Customer"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Register New Customer
              </h3>
              <button
                type="button"
                onClick={() => setShowAddCustomer(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {custModalError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {custModalError}
              </div>
            )}

            <form onSubmit={handleSaveCustomer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Customer Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Juan Dela Cruz"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Number (11 digits)
                </label>
                <input
                  type="tel"
                  required
                  maxLength={11}
                  value={newContact}
                  onChange={(e) => setNewContact(e.target.value)}
                  placeholder="09171234567"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address (optional)
                </label>
                <input
                  type="text"
                  value={newAddress}
                  onChange={(e) => setNewAddress(e.target.value)}
                  placeholder="Barangay / Town"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomer(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={custSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {custSaving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {receiptOrder && (
        <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
      )}
    </div>
  );
}
