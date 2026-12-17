import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Droplets,
  PackageCheck,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { OrderStatus, PaymentStatus } from '../types';

export function OrderStatusText({ status }: { status: OrderStatus }) {
  const config: Record<OrderStatus, { color: string; Icon: typeof Clock }> = {
    Received: { color: 'text-slate-700', Icon: Clock },
    Washing: { color: 'text-blue-700', Icon: Droplets },
    Drying: { color: 'text-amber-700', Icon: Wind },
    'Ready for Pickup': { color: 'text-emerald-700', Icon: PackageCheck },
    Released: { color: 'text-slate-500', Icon: CheckCircle2 },
  };
  const { color, Icon } = config[status] ?? config.Received;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function PaymentStatusText({ status }: { status: PaymentStatus }) {
  const config: Record<PaymentStatus, { color: string; Icon: typeof Clock }> = {
    Unpaid: { color: 'text-red-700', Icon: AlertCircle },
    'Partially Paid': { color: 'text-amber-700', Icon: Clock },
    'Fully Paid': { color: 'text-emerald-700', Icon: Sparkles },
  };
  const { color, Icon } = config[status] ?? config.Unpaid;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
