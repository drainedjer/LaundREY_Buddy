import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Search,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import { formatDateTime, formatPeso, formatWeight } from '../lib/format';
import type { OrderStatus, PublicOrderTrackResult, PublicUser } from '../types';
import { BrandMark } from './BrandMark';
import { OrderStatusText, PaymentStatusText } from './StatusLabel';

interface PortalAuthViewProps {
  ownerConfigured: boolean;
  envManaged: boolean;
  onAuthenticated: (user: PublicUser) => void;
}

const TRACKER_STEPS: OrderStatus[] = [
  'Received',
  'Washing',
  'Drying',
  'Ready for Pickup',
  'Released',
];

export function PortalAuthView({
  ownerConfigured,
  envManaged,
  onAuthenticated,
}: PortalAuthViewProps) {
  const [activeTab, setActiveTab] = useState<'login' | 'track'>('login');

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // First-run Owner Setup state
  const [ownerFullName, setOwnerFullName] = useState('Raynaldo Rivera');
  const [ownerUsername, setOwnerUsername] = useState('owner');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [ownerConfirm, setOwnerConfirm] = useState('');

  // Public Order Status Tracker (UC-01)
  const [orderQuery, setOrderQuery] = useState('O-002');
  const [trackedOrder, setTrackedOrder] = useState<PublicOrderTrackResult | null>(null);
  const [trackError, setTrackError] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (!username.trim() || !password) {
      setAuthError('Enter your username and password.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleOwnerSetupSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    if (!ownerFullName.trim()) {
      setAuthError('Owner full name is required.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]{3,30}$/.test(ownerUsername.trim())) {
      setAuthError('Username must be 3–30 alphanumeric characters.');
      return;
    }
    if (ownerPassword.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }
    if (ownerPassword !== ownerConfirm) {
      setAuthError('Passwords do not match.');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: PublicUser }>('/api/auth/setup-owner', {
        method: 'POST',
        body: JSON.stringify({
          full_name: ownerFullName.trim(),
          username: ownerUsername.trim().toLowerCase(),
          password: ownerPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete owner setup.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleTrackOrder(e: FormEvent) {
    e.preventDefault();
    setTrackError('');
    if (!orderQuery.trim()) {
      setTrackError('Enter your laundry order number (e.g., O-001).');
      return;
    }
    setTrackLoading(true);
    try {
      const res = await apiRequest<{ order: PublicOrderTrackResult }>(
        `/api/public/track-order?orderNumber=${encodeURIComponent(orderQuery.trim())}`,
      );
      setTrackedOrder(res.order);
    } catch (err) {
      setTrackedOrder(null);
      setTrackError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setTrackLoading(false);
    }
  }

  const currentStepIndex = trackedOrder
    ? TRACKER_STEPS.indexOf(trackedOrder.order_status)
    : -1;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <BrandMark size={34} />
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Your LaundREY Buddy
            </span>
          </div>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('login')}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'login'
                  ? 'border-blue-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Staff &amp; Owner Portal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('track')}
              className={`whitespace-nowrap shrink-0 pb-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'track'
                  ? 'border-blue-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Track Laundry Order
            </button>
          </nav>

          <div className="hidden sm:block shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'login' ? 'track' : 'login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeTab === 'login' ? 'Check Order Status' : 'Staff Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Content */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Shop Context Panel */}
          <section className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-medium text-blue-300 tracking-wide">
                Purok 4, Talaibon, Ibaan, Batangas
              </p>
              <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight leading-snug text-balance">
                Centralized Laundry Records, Order Tracking &amp; Sales Monitoring
              </h1>
              <p className="mt-4 text-sm text-slate-300 leading-relaxed">
                Manage everyday clothes, comforters, blankets, curtains, towels, and custom laundry
                requests in one organized workspace for the shop owner and staff.
              </p>

              <dl className="mt-8 pt-6 border-t border-slate-800 space-y-4 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Operating Hours</dt>
                  <dd className="font-mono text-slate-100 tabular-nums">7:00 AM – 5:00 PM</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Shop Contact</dt>
                  <dd className="font-mono text-slate-100 tabular-nums">0912-977-3766</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Payment Channels</dt>
                  <dd className="text-slate-100">Cash · GCash · Maya</dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-400">Equipment Capacity</dt>
                  <dd className="font-mono text-slate-100 tabular-nums">6 Washing Units</dd>
                </div>
              </dl>
            </div>

            <div className="mt-8 pt-5 border-t border-slate-800 flex items-start gap-2.5 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                Protected under the Data Privacy Act of 2012 (RA 10173). Customer details and
                transaction records are restricted to authorized personnel.
              </p>
            </div>
          </section>

          {/* Right Interactive Form Panel */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-center">
            {activeTab === 'track' ? (
              <div>
                <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Check Laundry Order Status
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Enter your Order ID from your claim stub (sample orders: O-001 to O-006).
                    </p>
                  </div>
                </div>

                <form onSubmit={handleTrackOrder} className="mt-5 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={orderQuery}
                      onChange={(e) => setOrderQuery(e.target.value)}
                      placeholder="Enter Order ID (e.g., O-002)"
                      aria-label="Order ID"
                      className="w-full pl-10 pr-4 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={trackLoading}
                    className="px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {trackLoading ? 'Searching...' : 'Track Order'}
                  </button>
                </form>

                {trackError && (
                  <div className="mt-4 flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{trackError}</span>
                  </div>
                )}

                {trackedOrder && (
                  <div className="mt-6 pt-5 border-t border-slate-200 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-500">
                          Order <span className="font-mono font-semibold text-slate-900">{trackedOrder.order_number}</span> · Received {formatDateTime(trackedOrder.order_date)}
                        </p>
                        <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                          {trackedOrder.customer_first_name}&apos;s {trackedOrder.laundry_type}
                        </h3>
                        <p className="text-sm text-slate-600">
                          {trackedOrder.service_type} · <span className="font-mono tabular-nums">{formatWeight(trackedOrder.laundry_weight)}</span>
                        </p>
                      </div>
                      <div className="text-right">
                        <OrderStatusText status={trackedOrder.order_status} />
                        <div className="mt-1">
                          <PaymentStatusText status={trackedOrder.payment_status} />
                        </div>
                      </div>
                    </div>

                    {/* 5-Stage Laundry Progress Bar */}
                    <div>
                      <div className="grid grid-cols-5 gap-1.5">
                        {TRACKER_STEPS.map((step, idx) => {
                          const completed = idx <= currentStepIndex;
                          const isCurrent = idx === currentStepIndex;
                          return (
                            <div key={step} className="flex flex-col gap-1.5">
                              <div
                                className={`h-2 rounded-full transition-colors ${
                                  completed
                                    ? isCurrent
                                      ? 'bg-blue-600'
                                      : 'bg-emerald-600'
                                    : 'bg-slate-200'
                                }`}
                              />
                              <span
                                className={`text-[11px] leading-tight ${
                                  isCurrent
                                    ? 'font-semibold text-blue-700'
                                    : completed
                                      ? 'text-slate-700'
                                      : 'text-slate-400'
                                }`}
                              >
                                {step}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Financial Summary */}
                    <div className="grid grid-cols-3 gap-4 py-3.5 border-y border-slate-200 text-sm">
                      <div>
                        <p className="text-xs text-slate-500">Total Amount</p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPeso(trackedOrder.total_amount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Amount Paid</p>
                        <p className="mt-0.5 font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatPeso(trackedOrder.amount_paid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Remaining Balance</p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                          {formatPeso(trackedOrder.remaining_balance)}
                        </p>
                      </div>
                    </div>

                    {/* Status History Timeline */}
                    <div>
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2.5">
                        Status History
                      </h4>
                      <ul className="space-y-2 text-xs">
                        {trackedOrder.status_history.map((item, idx) => (
                          <li key={`${item.new_status}-${idx}`} className="flex items-center justify-between gap-4 text-slate-700">
                            <span className="inline-flex items-center gap-1.5 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                              {item.new_status}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              {formatDateTime(item.update_date)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            ) : !ownerConfigured && !envManaged ? (
              /* First-Run Owner Setup Form */
              <div>
                <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
                  <UserPlus className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Initial Owner Account Setup
                    </h2>
                    <p className="text-sm text-slate-600">
                      Set up the shop owner administrator credentials to unlock the workspace.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleOwnerSetupSubmit} className="mt-5 space-y-4">
                  {authError && (
                    <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Owner Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={ownerFullName}
                        onChange={(e) => setOwnerFullName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Owner Username
                      </label>
                      <input
                        type="text"
                        required
                        value={ownerUsername}
                        onChange={(e) => setOwnerUsername(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Create Password (min. 8 characters)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={ownerPassword}
                        onChange={(e) => setOwnerPassword(e.target.value)}
                        placeholder="Enter secure password"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Confirm Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={ownerConfirm}
                        onChange={(e) => setOwnerConfirm(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 px-4 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {authLoading ? 'Configuring Account...' : 'Complete Setup & Enter Workspace'}
                  </button>
                </form>
              </div>
            ) : (
              /* Standard Owner / Staff Login Form */
              <div>
                <div className="flex items-center gap-2.5 pb-4 border-b border-slate-200">
                  <Lock className="w-5 h-5 text-blue-600 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Sign In to Your LaundREY Buddy
                    </h2>
                    <p className="text-sm text-slate-600">
                      Authorized shop owner and laundry staff access only.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                  {authError && (
                    <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <div>
                    <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Username
                    </label>
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g., owner or staff"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full py-2.5 px-4 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {authLoading ? 'Signing In...' : 'Sign In'}
                  </button>

                  <p className="text-xs text-slate-500 pt-2">
                    Forgot password? Contact the shop owner (Raynaldo Rivera) to reset your account.
                    Inactive sessions automatically end after 30 minutes.
                  </p>
                </form>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
