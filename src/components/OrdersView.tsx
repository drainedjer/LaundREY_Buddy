import { useEffect, useState } from 'react';
import { CreditCard, Printer, Search, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatPeso, formatWeight } from '../lib/format';
import type { LaundryOrder, OrderStatus } from '../types';
import { ReceiptModal } from './ReceiptModal';
import { OrderStatusText, PaymentStatusText } from './StatusLabel';

interface OrdersViewProps {
  initialSelectedOrder?: LaundryOrder | null;
  onClearInitialSelected?: () => void;
  onNavigateNewOrder: () => void;
  onQuickPayOrder: (order: LaundryOrder) => void;
}

const STATUS_FILTERS: Array<'All' | OrderStatus> = [
  'All',
  'Received',
  'Washing',
  'Drying',
  'Ready for Pickup',
  'Released',
];

const WORKFLOW_STATUSES: OrderStatus[] = [
  'Received',
  'Washing',
  'Drying',
  'Ready for Pickup',
  'Released',
];

export function OrdersView({
  initialSelectedOrder,
  onClearInitialSelected,
  onNavigateNewOrder,
  onQuickPayOrder,
}: OrdersViewProps) {
  const [orders, setOrders] = useState<LaundryOrder[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<LaundryOrder | null>(initialSelectedOrder ?? null);
  const [receiptOrder, setReceiptOrder] = useState<LaundryOrder | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  async function fetchOrders(q = search, status = statusFilter) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (status !== 'All') params.set('status', status);
      const res = await apiRequest<{ orders: LaundryOrder[] }>(`/api/orders?${params.toString()}`);
      setOrders(res.orders);
      if (selectedOrder) {
        const refreshed = res.orders.find((o) => o.order_id === selectedOrder.order_id);
        if (refreshed) setSelectedOrder(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchOrders(search, statusFilter);
  }, [statusFilter]);

  useEffect(() => {
    if (initialSelectedOrder) {
      setSelectedOrder(initialSelectedOrder);
      onClearInitialSelected?.();
    }
  }, [initialSelectedOrder]);

  async function handleStatusChange(orderId: number, newStatus: OrderStatus) {
    setUpdatingStatus(true);
    setError('');
    try {
      const res = await apiRequest<{ order: LaundryOrder }>(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ new_status: newStatus }),
      });
      setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
      if (selectedOrder?.order_id === orderId) {
        setSelectedOrder(res.order);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void fetchOrders(e.target.value, statusFilter);
              }}
              placeholder="Search Order # or customer..."
              aria-label="Search orders"
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="button"
            onClick={onNavigateNewOrder}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            + New Order
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading && orders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading laundry orders...</div>
        ) : orders.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No laundry orders match your filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
                void fetchOrders('', 'All');
              }}
              className="mt-3 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Laundry &amp; Service</th>
                  <th className="py-3 px-4 text-right">Weight</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Order Status</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {orders.map((order) => (
                  <tr
                    key={order.order_id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="font-mono font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {order.order_number}
                      </button>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {formatDateTime(order.order_date)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{order.customer_name}</div>
                      <div className="font-mono text-xs text-slate-500 tabular-nums">
                        {order.contact_number}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900">{order.laundry_type}</div>
                      <div className="text-xs text-slate-500">{order.service_type}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                      {formatWeight(order.laundry_weight)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-slate-900 tabular-nums">
                      {formatPeso(order.total_amount)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatPeso(order.remaining_balance)}
                      </div>
                      <PaymentStatusText status={order.payment_status} />
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={order.order_status}
                        disabled={updatingStatus}
                        onChange={(e) =>
                          void handleStatusChange(order.order_id, e.target.value as OrderStatus)
                        }
                        aria-label={`Update status for ${order.order_number}`}
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                      >
                        {WORKFLOW_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {order.remaining_balance > 0 && (
                          <button
                            type="button"
                            onClick={() => onQuickPayOrder(order)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(order)}
                          aria-label={`Print receipt for ${order.order_number}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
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

      {/* Order Detail Drawer */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Order details for ${selectedOrder.order_number}`}
        >
          <div className="bg-white w-full max-w-lg h-full overflow-y-auto border-l border-slate-200 p-6 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-start justify-between pb-4 border-b border-slate-200">
                <div>
                  <p className="font-mono text-xs text-slate-500">
                    {selectedOrder.order_number} · {selectedOrder.customer_code}
                  </p>
                  <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                    {selectedOrder.customer_name}
                  </h3>
                  <p className="font-mono text-xs text-slate-500">{selectedOrder.contact_number}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Current Order Status</p>
                  <div className="mt-1">
                    <OrderStatusText status={selectedOrder.order_status} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Payment Status</p>
                  <div className="mt-1">
                    <PaymentStatusText status={selectedOrder.payment_status} />
                  </div>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Laundry &amp; Service</p>
                  <p className="mt-0.5 font-medium text-slate-900">
                    {selectedOrder.laundry_type} · {selectedOrder.service_type}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Weight &amp; Rate</p>
                  <p className="mt-0.5 font-mono text-slate-900 tabular-nums">
                    {formatWeight(selectedOrder.laundry_weight)} @ {formatPeso(selectedOrder.unit_rate)}/kg
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Total / Paid</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                    {formatPeso(selectedOrder.total_amount)} / {formatPeso(selectedOrder.amount_paid)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Remaining Balance</p>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 tabular-nums">
                    {formatPeso(selectedOrder.remaining_balance)}
                  </p>
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Notes: </span>
                  {selectedOrder.notes}
                </div>
              )}

              {/* Status Change History */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                  Order Status History
                </h4>
                <ul className="space-y-2.5 text-xs">
                  {(selectedOrder.status_history ?? []).map((h) => (
                    <li key={h.status_id} className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {h.previous_status ? `${h.previous_status} → ${h.new_status}` : h.new_status}
                        </p>
                        <p className="text-slate-500">Updated by {h.updated_by_name}</p>
                      </div>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {formatDateTime(h.update_date)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Payment History */}
              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                  Recorded Payments
                </h4>
                {(selectedOrder.payments ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">No payments recorded for this order yet.</p>
                ) : (
                  <ul className="space-y-2.5 text-xs">
                    {(selectedOrder.payments ?? []).map((p) => (
                      <li key={p.payment_id} className="flex items-start justify-between gap-4">
                        <div>
                          <p className="font-semibold text-slate-800">
                            {p.payment_method}{' '}
                            <span className="font-mono">{formatPeso(p.payment_amount)}</span>
                          </p>
                          <p className="text-slate-500">
                            By {p.recorded_by_name}
                            {p.reference_number ? ` · Ref: ${p.reference_number}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-slate-500 tabular-nums shrink-0">
                          {formatDateTime(p.payment_date)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="pt-4 mt-6 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiptOrder(selectedOrder)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Print Receipt</span>
              </button>
              {selectedOrder.remaining_balance > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedOrder;
                    setSelectedOrder(null);
                    onQuickPayOrder(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Record Payment</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {receiptOrder && (
        <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
      )}
    </div>
  );
}
