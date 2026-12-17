import { useEffect, useState, type FormEvent } from 'react';
import { Edit2, History, Search, UserPlus, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatPeso, formatShortDate, formatWeight } from '../lib/format';
import type { Customer, LaundryOrder } from '../types';
import { OrderStatusText, PaymentStatusText } from './StatusLabel';

interface CustomerSummary extends Customer {
  order_count: number;
  total_billed: number;
  outstanding_balance: number;
}

export function CustomersView() {
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modal Add/Edit
  const [editingCustomer, setEditingCustomer] = useState<CustomerSummary | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [contactInput, setContactInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);

  // History Drawer
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyOrders, setHistoryOrders] = useState<LaundryOrder[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function fetchCustomers(q = search) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const res = await apiRequest<{ customers: CustomerSummary[] }>(
        `/api/customers?${params.toString()}`,
      );
      setCustomers(res.customers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchCustomers('');
  }, []);

  function openAddModal() {
    setEditingCustomer(null);
    setNameInput('');
    setContactInput('');
    setAddressInput('');
    setModalError('');
    setShowModal(true);
  }

  function openEditModal(customer: CustomerSummary) {
    setEditingCustomer(customer);
    setNameInput(customer.customer_name);
    setContactInput(customer.contact_number);
    setAddressInput(customer.address);
    setModalError('');
    setShowModal(true);
  }

  async function handleSaveCustomer(e: FormEvent) {
    e.preventDefault();
    setModalError('');
    if (nameInput.trim().length < 2 || nameInput.trim().length > 100) {
      setModalError('Customer name is required (2–100 characters).');
      return;
    }
    if (!/^09\d{9}$/.test(contactInput.trim())) {
      setModalError('Enter a valid mobile number (09XXXXXXXXX).');
      return;
    }

    setSaving(true);
    try {
      if (editingCustomer) {
        await apiRequest(`/api/customers/${editingCustomer.customer_id}`, {
          method: 'PUT',
          body: JSON.stringify({
            customer_name: nameInput.trim(),
            contact_number: contactInput.trim(),
            address: addressInput.trim(),
          }),
        });
      } else {
        await apiRequest('/api/customers', {
          method: 'POST',
          body: JSON.stringify({
            customer_name: nameInput.trim(),
            contact_number: contactInput.trim(),
            address: addressInput.trim(),
          }),
        });
      }
      setShowModal(false);
      await fetchCustomers(search);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save customer record.');
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(customer: CustomerSummary) {
    setHistoryCustomer(customer);
    setHistoryLoading(true);
    try {
      const res = await apiRequest<{ customer: Customer; orders: LaundryOrder[] }>(
        `/api/customers/${customer.customer_id}`,
      );
      setHistoryCustomer(res.customer);
      setHistoryOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load customer history.');
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">Customer Records</h2>
          <p className="text-xs text-slate-500">
            Search customer profiles, contact numbers, and past laundry transactions
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void fetchCustomers(e.target.value);
              }}
              placeholder="Search name, C001, or 09..."
              aria-label="Search customer records"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Customer</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && customers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading customers...</div>
        ) : customers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No matching customer records found.</p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
            >
              Add New Customer
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Customer Name</th>
                  <th className="py-3 px-4">Contact No.</th>
                  <th className="py-3 px-4">Address</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {customers.map((c) => (
                  <tr key={c.customer_id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-600">
                      {c.customer_code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{c.customer_name}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Registered {formatShortDate(c.date_registered)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 tabular-nums">
                      {c.contact_number}
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                      {c.address || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                      {c.order_count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      <span className={c.outstanding_balance > 0 ? 'text-amber-700' : 'text-slate-700'}>
                        {formatPeso(c.outstanding_balance)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openHistory(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          aria-label={`Edit ${c.customer_name}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingCustomer ? 'Edit Customer Record' : 'Add Customer Record'}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                {editingCustomer ? `Edit ${editingCustomer.customer_code}` : 'Add New Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {modalError}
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
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Number (09XXXXXXXXX)
                </label>
                <input
                  type="tel"
                  required
                  maxLength={11}
                  value={contactInput}
                  onChange={(e) => setContactInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Customer Transaction History Drawer */}
      {historyCustomer && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Transaction history for ${historyCustomer.customer_name}`}
        >
          <div className="bg-white w-full max-w-lg h-full overflow-y-auto border-l border-slate-200 p-6 space-y-5">
            <div className="flex items-start justify-between pb-4 border-b border-slate-200">
              <div>
                <p className="font-mono text-xs text-slate-500">{historyCustomer.customer_code}</p>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {historyCustomer.customer_name}
                </h3>
                <p className="text-xs text-slate-500">
                  <span className="font-mono">{historyCustomer.contact_number}</span> ·{' '}
                  {historyCustomer.address || 'No address'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {historyLoading ? (
              <p className="text-sm text-slate-500">Loading transaction history...</p>
            ) : historyOrders.length === 0 ? (
              <p className="text-sm text-slate-500">No laundry transactions recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {historyOrders.map((order) => (
                  <div
                    key={order.order_id}
                    className="border border-slate-200 rounded-lg p-4 space-y-2 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">
                        {order.order_number}
                      </span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        {formatDateTime(order.order_date)}
                      </span>
                    </div>
                    <p className="text-slate-700">
                      {order.laundry_type} · {order.service_type} ·{' '}
                      <span className="font-mono">{formatWeight(order.laundry_weight)}</span>
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-3">
                        <OrderStatusText status={order.order_status} />
                        <PaymentStatusText status={order.payment_status} />
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        Total {formatPeso(order.total_amount)} · Bal {formatPeso(order.remaining_balance)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
