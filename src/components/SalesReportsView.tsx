import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTime, formatPeso, formatShortDate } from '../lib/format';
import type { SalesReportData } from '../types';
import { PaymentStatusText } from './StatusLabel';

export function SalesReportsView() {
  const [period, setPeriod] = useState<'Daily' | 'Weekly' | 'Monthly'>('Weekly');
  const [report, setReport] = useState<SalesReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchReport(selectedPeriod: 'Daily' | 'Weekly' | 'Monthly') {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ report: SalesReportData }>(
        `/api/reports/sales?period=${selectedPeriod}`,
      );
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate sales report.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchReport(period);
  }, [period]);

  function handleExportCsv() {
    if (!report) return;
    const headers = [
      'Payment ID',
      'Order Number',
      'Customer',
      'Method',
      'Amount (PHP)',
      'Status',
      'Payment Date',
      'Recorded By',
    ];
    const rows = report.transactions.map((t) => [
      String(t.payment_id),
      t.order_number,
      `"${t.customer_name.replace(/"/g, '""')}"`,
      t.payment_method,
      t.payment_amount.toFixed(2),
      t.payment_status,
      t.payment_date,
      `"${t.recorded_by_name.replace(/"/g, '""')}"`,
    ]);
    const summaryRows = [
      [],
      ['Report Period', report.period],
      ['Date Range', `${report.start_date} to ${report.end_date}`],
      ['Total Payments Collected (PHP)', report.total_payments_collected.toFixed(2)],
      ['Total Orders', String(report.total_orders)],
      ['Cash Collected (PHP)', report.by_method.Cash.toFixed(2)],
      ['GCash Collected (PHP)', report.by_method.GCash.toFixed(2)],
      ['Maya Collected (PHP)', report.by_method.Maya.toFixed(2)],
    ];

    const csv = [headers.join(','), ...rows.map((r) => r.join(',')), ...summaryRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laundrey-buddy-${report.period.toLowerCase()}-sales-${report.end_date}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const maxDaily = report
    ? Math.max(100, ...report.daily_breakdown.map((d) => d.collected))
    : 100;

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            Sales Monitoring &amp; Reports
          </h2>
          <p className="text-xs text-slate-500">
            {report
              ? `Reporting period: ${formatShortDate(report.start_date)} – ${formatShortDate(report.end_date)}`
              : 'Generate daily, weekly, and monthly revenue summaries'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['Daily', 'Weekly', 'Monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  period === p
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="p-10 text-center text-sm text-slate-500">Generating sales report...</div>
      ) : report ? (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">{report.period} Payments Collected</p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatPeso(report.total_payments_collected)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Laundry Orders ({report.period})</p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {report.total_orders}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Billed Order Value</p>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {formatPeso(report.total_order_value)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Shop Unpaid Balances</p>
              <p className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {formatPeso(report.total_outstanding_balance)}
              </p>
            </div>
          </div>

          {/* Payment Method Breakdown + Trend */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-slate-900 pb-3 border-b border-slate-200">
                Collections by Payment Method
              </h3>
              <dl className="space-y-3 text-sm">
                {(['Cash', 'GCash', 'Maya'] as const).map((method) => {
                  const val = report.by_method[method];
                  const pct =
                    report.total_payments_collected > 0
                      ? Math.round((val / report.total_payments_collected) * 100)
                      : 0;
                  return (
                    <div key={method} className="space-y-1">
                      <div className="flex justify-between">
                        <dt className="font-medium text-slate-700">{method}</dt>
                        <dd className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPeso(val)} <span className="text-xs text-slate-500">({pct}%)</span>
                        </dd>
                      </div>
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </dl>

              <div className="pt-4 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                  Orders by Service Type
                </h4>
                {report.by_service.length === 0 ? (
                  <p className="text-xs text-slate-500">No orders recorded in this period.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {report.by_service.map((s) => (
                      <li key={s.service_type} className="flex justify-between text-slate-700">
                        <span>
                          {s.service_type} ({s.orders})
                        </span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPeso(s.revenue)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
              <div className="pb-3 border-b border-slate-200">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Daily Collection Trend ({report.period})
                </h3>
                <p className="text-xs text-slate-500">
                  Collected payments grouped by day within the selected window
                </p>
              </div>

              <div className="mt-6 h-52 flex items-end gap-1.5 overflow-x-auto">
                {report.daily_breakdown.map((d) => {
                  const pct = Math.max(4, Math.round((d.collected / maxDaily) * 100));
                  return (
                    <div
                      key={d.date}
                      className="flex-1 min-w-[20px] h-full flex flex-col items-center justify-end gap-1"
                    >
                      <div className="w-full flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t ${
                            d.collected > 0 ? 'bg-blue-600' : 'bg-slate-200'
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`${d.label}: ${formatPeso(d.collected)} (${d.orders} orders)`}
                        />
                      </div>
                      <span className="text-[10px] text-slate-500 whitespace-nowrap">
                        {report.daily_breakdown.length <= 10 ? d.label : d.date.slice(8)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Detailed Transactions Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-base font-bold text-slate-900">
                Collected Payments in Period
              </h3>
            </div>

            {report.transactions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No payment records available for the selected reporting period.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Order ID</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {report.transactions.map((t) => (
                      <tr key={t.payment_id}>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {formatDateTime(t.payment_date)}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {t.order_number}
                        </td>
                        <td className="py-3 px-4 text-slate-800">{t.customer_name}</td>
                        <td className="py-3 px-4 text-slate-700">{t.payment_method}</td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPeso(t.payment_amount)}
                        </td>
                        <td className="py-3 px-4">
                          <PaymentStatusText status={t.payment_status} />
                        </td>
                        <td className="py-3 px-4 text-slate-600">{t.recorded_by_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
