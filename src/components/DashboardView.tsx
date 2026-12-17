import { useEffect, useState } from 'react';
import { ArrowRight, Plus, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatPeso, formatWeight } from '../lib/format';
import type { LaundryOrder, OrderStatus, UserRole } from '../types';
import { OrderStatusText, PaymentStatusText } from './StatusLabel';

interface DashboardSummary {
  sales_today: number;
  orders_today: number;
  active_queue_count: number;
  ready_for_pickup_count: number;
  total_customers: number;
  unpaid_balance_total: number;
  unpaid_orders_count: number;
  role: UserRole;
}

interface DashboardViewProps {
  onNavigate: (view: 'new-order' | 'orders' | 'customers' | 'payments' | 'reports') => void;
  onInspectOrder: (order: LaundryOrder) => void;
}

const NEXT_STATUS_MAP: Partial<Record<OrderStatus, OrderStatus>> = {
  Received: 'Washing',
  Washing: 'Drying',
  Drying: 'Ready for Pickup',
  'Ready for Pickup': 'Released',
};

export function DashboardView({ onNavigate, onInspectOrder }: DashboardViewProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [activeOrders, setActiveOrders] = useState<LaundryOrder[]>([]);
  const [weekChart, setWeekChart] = useState<Array<{ label: string; collected: number; orders: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  async function fetchDashboard() {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{
        summary: DashboardSummary;
        active_orders: LaundryOrder[];
        week_chart: Array<{ label: string; collected: number; orders: number }>;
      }>('/api/dashboard');
      setSummary(res.summary);
      setActiveOrders(res.active_orders);
      setWeekChart(res.week_chart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchDashboard();
  }, []);

  async function handleAdvanceStatus(order: LaundryOrder) {
    const nextStatus = NEXT_STATUS_MAP[order.order_status];
    if (!nextStatus) return;
    setUpdatingId(order.order_id);
    setError('');
    try {
      await apiRequest(`/api/orders/${order.order_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ new_status: nextStatus }),
      });
      await fetchDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setUpdatingId(null);
    }
  }

  const maxChartVal = Math.max(100, ...weekChart.map((d) => d.collected));

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-center justify-between gap-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Collected Today</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatPeso(summary?.sales_today ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary?.orders_today ?? 0} new order{summary?.orders_today === 1 ? '' : 's'} today
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Laundry Queue</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.active_queue_count ?? 0}
          </p>
          <p className="mt-1 text-xs text-emerald-700 font-medium tabular-nums">
            {summary?.ready_for_pickup_count ?? 0} ready for pickup
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Unpaid Balances</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatPeso(summary?.unpaid_balance_total ?? 0)}
          </p>
          <p className="mt-1 text-xs text-amber-700 font-medium tabular-nums">
            Across {summary?.unpaid_orders_count ?? 0} open order{summary?.unpaid_orders_count === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Customers</p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {summary?.total_customers ?? 0}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('customers')}
            className="mt-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
          >
            View customer directory
          </button>
        </div>
      </div>

      {/* Main Grid: Active Queue + 7-Day Collections */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Active Laundry Orders
              </h2>
              <p className="text-xs text-slate-500">
                Orders currently in shop workflow prior to release
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchDashboard()}
                aria-label="Refresh dashboard"
                className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Order</span>
              </button>
            </div>
          </div>

          {activeOrders.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No active laundry orders in the queue.</p>
              <p className="mt-1 text-xs text-slate-500">
                Create a new laundry order when a customer drops off items.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                Record First Order
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Service</th>
                    <th className="py-2.5 px-4 text-right">Weight</th>
                    <th className="py-2.5 px-4 text-right">Balance</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeOrders.map((order) => {
                    const nextStatus = NEXT_STATUS_MAP[order.order_status];
                    return (
                      <tr key={order.order_id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onInspectOrder(order)}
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
                        <td className="py-3 px-4 text-right">
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatPeso(order.remaining_balance)}
                          </div>
                          <div>
                            <PaymentStatusText status={order.payment_status} />
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <OrderStatusText status={order.order_status} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {nextStatus ? (
                            <button
                              type="button"
                              disabled={updatingId === order.order_id}
                              onClick={() => void handleAdvanceStatus(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              <span>Move to {nextStatus}</span>
                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
            <span className="text-slate-500">Showing up to 10 most recent active orders</span>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              Open Full Order Tracker
            </button>
          </div>
        </section>

        {/* Right Column: 7-Day Collections Chart + Quick Workflows */}
        <div className="xl:col-span-4 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  7-Day Payment Collections
                </h2>
                <p className="text-xs text-slate-500">Daily Cash, GCash &amp; Maya totals</p>
              </div>
              {summary?.role === 'Owner' && (
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Full Report
                </button>
              )}
            </div>

            <div className="mt-5 h-44 flex items-end justify-between gap-2">
              {weekChart.map((day) => {
                const heightPct = Math.max(6, Math.round((day.collected / maxChartVal) * 100));
                return (
                  <div key={day.label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {day.collected > 0 ? `₱${Math.round(day.collected)}` : '—'}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          day.collected > 0 ? 'bg-blue-600' : 'bg-slate-200'
                        }`}
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${formatPeso(day.collected)} (${day.orders} orders)`}
                      />
                    </div>
                    <span className="text-xs font-medium text-slate-600">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-slate-900">Quick Desk Actions</h2>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('new-order')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>Record Walk-In Laundry Order</span>
                <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>Record Customer Payment &amp; Receipt</span>
                <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('customers')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <span>Search Customer History</span>
                <ArrowRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
