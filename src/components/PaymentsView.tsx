import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, CreditCard, Printer, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatPeso } from '../lib/format';
import type { LaundryOrder, PaymentMethod, PaymentStatus } from '../types';
import { ReceiptModal } from './ReceiptModal';
import { PaymentStatusText } from './StatusLabel';

interface PaymentsLedgerItem {
  payment_id: number;
  order_id: number;
  order_number: string;
  customer_name: string;
  recorded_by_name: string;
  payment_amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  reference_number: string;
  payment_status: PaymentStatus;
}

interface PaymentsViewProps {
  initialPayOrder?: LaundryOrder | null;
  onClearInitialPayOrder?: () => void;
}

export function PaymentsView({ initialPayOrder, onClearInitialPayOrder }: PaymentsViewProps) {
  const [orders, setOrders] = useState<LaundryOrder[]>([]);
  const [ledger, setLedger] = useState<PaymentsLedgerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Payment Modal State
  const [payOrder, setPayOrder] = useState<LaundryOrder | null>(initialPayOrder ?? null);
  const [amountInput, setAmountInput] = useState('');
  const [methodInput, setMethodInput] = useState<PaymentMethod>('Cash');
  const [refInput, setRefInput] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState('');

  // Receipt Modal
  const [receiptOrder, setReceiptOrder] = useState<LaundryOrder | null>(null);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [ordRes, payRes] = await Promise.all([
        apiRequest<{ orders: LaundryOrder[] }>('/api/orders'),
        apiRequest<{ payments: PaymentsLedgerItem[] }>('/api/payments'),
      ]);
      setOrders(ordRes.orders);
      setLedger(payRes.payments);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load payment records.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (initialPayOrder) {
      openPayModal(initialPayOrder);
      onClearInitialPayOrder?.();
    }
  }, [initialPayOrder]);

  function openPayModal(order: LaundryOrder) {
    setPayOrder(order);
    setAmountInput(String(order.remaining_balance));
    setMethodInput('Cash');
    setRefInput('');
    setPayError('');
  }

  async function handleRecordPayment(e: FormEvent) {
    e.preventDefault();
    if (!payOrder) return;
    setPayError('');

    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Payment amount must be greater than ₱0.00.');
      return;
    }
    if (amt > payOrder.remaining_balance) {
      setPayError(`Amount cannot exceed the balance due (${formatPeso(payOrder.remaining_balance)}).`);
      return;
    }
    if (methodInput === 'GCash' && !/^\d{13}$/.test(refInput.trim())) {
      setPayError('Enter the 13-digit GCash reference number.');
      return;
    }

    setPaySubmitting(true);
    try {
      const res = await apiRequest<{ order: LaundryOrder }>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          order_id: payOrder.order_id,
          payment_amount: amt,
          payment_method: methodInput,
          reference_number: refInput.trim(),
        }),
      });
      setPayOrder(null);
      setSuccessMsg(
        `Payment of ${formatPeso(amt)} recorded for ${res.order.order_number} (${res.order.payment_status}).`,
      );
      setReceiptOrder(res.order);
      await loadData();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to save payment.');
    } finally {
      setPaySubmitting(false);
    }
  }

  const openBalances = orders.filter((o) => o.remaining_balance > 0);

  return (
    <div className="space-y-6">
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-4 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {/* Orders with Remaining Balance */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Pending &amp; Partial Balances
            </h2>
            <p className="text-xs text-slate-500">
              Orders awaiting full or partial settlement via Cash, GCash, or Maya
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
            {openBalances.length} open order{openBalances.length === 1 ? '' : 's'}
          </span>
        </div>

        {loading && orders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading payment queue...</div>
        ) : openBalances.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            All recorded laundry orders are currently fully paid.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Paid</th>
                  <th className="py-3 px-4 text-right">Balance Due</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {openBalances.map((order) => (
                  <tr key={order.order_id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {order.order_number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{order.customer_name}</div>
                      <div className="font-mono text-xs text-slate-500">{order.contact_number}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700 tabular-nums">
                      {formatPeso(order.total_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 tabular-nums">
                      {formatPeso(order.amount_paid)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatPeso(order.remaining_balance)}
                    </td>
                    <td className="py-3 px-4">
                      <PaymentStatusText status={order.payment_status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openPayModal(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Record Payment</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recorded Payments Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">Payment History</h2>
          <p className="text-xs text-slate-500">All recorded transactions and claim receipts</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Method &amp; Ref</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledger.map((item) => {
                const parentOrder = orders.find((o) => o.order_id === item.order_id);
                return (
                  <tr key={item.payment_id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                      {formatDateTime(item.payment_date)}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {item.order_number}
                    </td>
                    <td className="py-3 px-4 text-slate-800">{item.customer_name}</td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-800">{item.payment_method}</span>
                      {item.reference_number && (
                        <span className="block font-mono text-[11px] text-slate-500">
                          Ref: {item.reference_number}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatPeso(item.payment_amount)}
                    </td>
                    <td className="py-3 px-4">
                      <PaymentStatusText status={item.payment_status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {parentOrder && (
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(parentOrder)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Print</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Record Payment Modal */}
      {payOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Record payment for ${payOrder.order_number}`}
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Record Payment · {payOrder.order_number}
                </h3>
                <p className="text-xs text-slate-500">{payOrder.customer_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
              <div>
                <p className="text-slate-500">Total</p>
                <p className="font-mono font-semibold text-slate-900">
                  {formatPeso(payOrder.total_amount)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Paid</p>
                <p className="font-mono font-semibold text-emerald-700">
                  {formatPeso(payOrder.amount_paid)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Balance Due</p>
                <p className="font-mono font-bold text-slate-900">
                  {formatPeso(payOrder.remaining_balance)}
                </p>
              </div>
            </div>

            {payError && (
              <div className="flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{payError}</span>
              </div>
            )}

            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Cash', 'GCash', 'Maya'] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMethodInput(m)}
                      className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        methodInput === m
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount Received (PHP)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={payOrder.remaining_balance}
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>

              {methodInput === 'GCash' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GCash Reference Number (13 digits required)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={13}
                    value={refInput}
                    onChange={(e) => setRefInput(e.target.value)}
                    placeholder="9024817362514"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              {methodInput === 'Maya' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Maya Reference Number (optional)
                  </label>
                  <input
                    type="text"
                    value={refInput}
                    onChange={(e) => setRefInput(e.target.value)}
                    placeholder="Optional reference code"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayOrder(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySubmitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {paySubmitting ? 'Saving...' : 'Save Payment & Print Receipt'}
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
