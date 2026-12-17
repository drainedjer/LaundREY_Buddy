import { Printer, X } from 'lucide-react';
import { formatDateTime, formatPeso, formatWeight } from '../lib/format';
import type { LaundryOrder } from '../types';

interface ReceiptModalProps {
  order: LaundryOrder;
  onClose: () => void;
}

export function ReceiptModal({ order, onClose }: ReceiptModalProps) {
  const latestPayment = order.payments && order.payments.length > 0 ? order.payments[0] : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Laundry Claim Stub and Payment Receipt"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm shadow-lg overflow-hidden">
        <div className="no-print flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
          <h3 className="font-display text-sm font-bold text-slate-900">
            58mm Claim Stub &amp; Receipt
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable 58mm Thermal Receipt Area */}
        <div className="p-5 font-mono text-xs text-slate-900 space-y-3 bg-white">
          <div className="text-center border-b border-dashed border-slate-300 pb-3">
            <p className="text-sm font-bold tracking-tight">YOUR LAUNDREY BUDDY</p>
            <p className="text-[11px] text-slate-600">Purok 4, Talaibon, Ibaan, Batangas</p>
            <p className="text-[11px] text-slate-600">Tel: 0912-977-3766</p>
            <p className="text-[11px] text-slate-600">Open Daily: 7:00 AM - 5:00 PM</p>
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between">
              <span className="text-slate-500">Order No:</span>
              <span className="font-bold">{order.order_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Date:</span>
              <span>{formatDateTime(order.order_date)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Customer:</span>
              <span className="font-semibold text-right">{order.customer_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Contact:</span>
              <span>{order.contact_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Status:</span>
              <span className="font-semibold">{order.order_status}</span>
            </div>
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-3">
            <p className="font-semibold">
              {order.laundry_type} ({order.service_type})
            </p>
            <div className="flex justify-between text-slate-700">
              <span>
                {formatWeight(order.laundry_weight)} x {formatPeso(order.unit_rate)}/kg
              </span>
              <span className="font-semibold text-slate-900">
                {formatPeso(order.total_amount)}
              </span>
            </div>
            {order.notes && (
              <p className="text-[11px] text-slate-500 pt-1">Note: {order.notes}</p>
            )}
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between font-bold text-sm">
              <span>TOTAL AMOUNT</span>
              <span>{formatPeso(order.total_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Amount Paid</span>
              <span>{formatPeso(order.amount_paid)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span>Remaining Balance</span>
              <span>{formatPeso(order.remaining_balance)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment Status</span>
              <span>{order.payment_status}</span>
            </div>
            {latestPayment && (
              <div className="flex justify-between text-[11px] text-slate-600 pt-1">
                <span>Last Payment ({latestPayment.payment_method})</span>
                <span>{formatPeso(latestPayment.payment_amount)}</span>
              </div>
            )}
            {latestPayment?.reference_number && (
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Ref No.</span>
                <span>{latestPayment.reference_number}</span>
              </div>
            )}
          </div>

          <div className="text-center text-[11px] text-slate-500 space-y-1 pt-1">
            <p>Present this stub when claiming laundry.</p>
            <p>Track status online using Order No: {order.order_number}</p>
            <p className="font-semibold text-slate-700 pt-1">Thank you for trusting us!</p>
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-2 px-4 py-3 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print Stub / Receipt</span>
          </button>
        </div>
      </div>
    </div>
  );
}
