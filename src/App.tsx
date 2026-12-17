import { useEffect, useState } from 'react';
import {
  BarChart3,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { NewOrderView } from './components/NewOrderView';
import { OrdersView } from './components/OrdersView';
import { PaymentsView } from './components/PaymentsView';
import { PortalAuthView } from './components/PortalAuthView';
import { SalesReportsView } from './components/SalesReportsView';
import { SystemAdminView } from './components/SystemAdminView';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './lib/api';
import type { LaundryOrder, PublicUser } from './types';

type AppRoute =
  | 'dashboard'
  | 'new-order'
  | 'orders'
  | 'customers'
  | 'payments'
  | 'reports'
  | 'admin';

const INACTIVITY_LIMIT_MS = 30 * 60 * 1000; // 30-minute auto logout (NFR-05 & Section 6.7)

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  'new-order': 'New Laundry Order',
  orders: 'Laundry Orders & Status Tracker',
  customers: 'Customer Records',
  payments: 'Payments & Receipts',
  reports: 'Sales Reports',
  admin: 'System Administration',
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [ownerConfigured, setOwnerConfigured] = useState(false);
  const [envManaged, setEnvManaged] = useState(false);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);

  const [activeRoute, setActiveRoute] = useState<AppRoute>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inspectOrder, setInspectOrder] = useState<LaundryOrder | null>(null);
  const [payOrderTarget, setPayOrderTarget] = useState<LaundryOrder | null>(null);

  async function refreshBootstrapStatus() {
    try {
      const status = await apiRequest<{ owner_configured: boolean; env_managed: boolean }>(
        '/api/auth/bootstrap-status',
      );
      setOwnerConfigured(status.owner_configured);
      setEnvManaged(status.env_managed);
    } catch {
      // Fallback safely
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    void refreshBootstrapStatus();
  }, []);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network failure
    }
    setAuthToken(null);
    setCurrentUser(null);
    setActiveRoute('dashboard');
    void refreshBootstrapStatus();
  }

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setCurrentUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // 30-minute client inactivity auto-logout
  useEffect(() => {
    if (!currentUser) return;
    let timer = window.setTimeout(() => {
      void handleLogout();
    }, INACTIVITY_LIMIT_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void handleLogout();
      }, INACTIVITY_LIMIT_MS);
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    return () => {
      window.clearTimeout(timer);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [currentUser]);

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <BrandMark size={28} />
          <span>Loading Your LaundREY Buddy...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <PortalAuthView
        ownerConfigured={ownerConfigured}
        envManaged={envManaged}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setOwnerConfigured(true);
          setActiveRoute('dashboard');
        }}
      />
    );
  }

  const navItems: Array<{
    id: AppRoute;
    label: string;
    Icon: typeof LayoutDashboard;
    ownerOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
    { id: 'new-order', label: 'New Order', Icon: PlusCircle },
    { id: 'orders', label: 'Laundry Orders', Icon: ClipboardList },
    { id: 'customers', label: 'Customer Records', Icon: Users },
    { id: 'payments', label: 'Payments & Receipts', Icon: CreditCard },
    { id: 'reports', label: 'Sales Reports', Icon: BarChart3, ownerOnly: true },
    { id: 'admin', label: 'System Admin', Icon: Settings, ownerOnly: true },
  ];

  const visibleNav = navItems.filter(
    (item) => !item.ownerOnly || currentUser.user_role === 'Owner',
  );

  function navigateTo(route: AppRoute) {
    setActiveRoute(route);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <BrandMark size={32} />
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            Your LaundREY Buddy
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {visibleNav.map(({ id, label, Icon }) => {
            const active = activeRoute === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTo(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{currentUser.full_name}</p>
            <p className="text-slate-400">
              {currentUser.user_role} · <span className="font-mono">{currentUser.username}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-slate-900 text-slate-100 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BrandMark size={28} />
                <span className="font-display text-sm font-bold text-white">
                  Your LaundREY Buddy
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {visibleNav.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                    activeRoute === id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-slate-800 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 sticky top-0 z-20">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden sm:inline text-slate-400 whitespace-nowrap">
                  Your LaundREY Buddy
                </span>
                <span className="hidden sm:inline text-slate-300">/</span>
                <h1 className="font-display font-bold text-slate-900 truncate">
                  {ROUTE_TITLES[activeRoute]}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {activeRoute !== 'new-order' && (
                <button
                  type="button"
                  onClick={() => navigateTo('new-order')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  + New Order
                </button>
              )}
              <span className="hidden md:inline text-xs text-slate-600 whitespace-nowrap">
                {currentUser.full_name} ({currentUser.user_role})
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto pb-20 lg:pb-8">
          {activeRoute === 'dashboard' && (
            <DashboardView
              onNavigate={(r) => navigateTo(r)}
              onInspectOrder={(order) => {
                setInspectOrder(order);
                navigateTo('orders');
              }}
            />
          )}

          {activeRoute === 'new-order' && (
            <NewOrderView
              onOrderCreated={() => {
                // Keep confirmation banner visible on New Order screen
              }}
            />
          )}

          {activeRoute === 'orders' && (
            <OrdersView
              initialSelectedOrder={inspectOrder}
              onClearInitialSelected={() => setInspectOrder(null)}
              onNavigateNewOrder={() => navigateTo('new-order')}
              onQuickPayOrder={(order) => {
                setPayOrderTarget(order);
                navigateTo('payments');
              }}
            />
          )}

          {activeRoute === 'customers' && <CustomersView />}

          {activeRoute === 'payments' && (
            <PaymentsView
              initialPayOrder={payOrderTarget}
              onClearInitialPayOrder={() => setPayOrderTarget(null)}
            />
          )}

          {activeRoute === 'reports' && currentUser.user_role === 'Owner' && (
            <SalesReportsView />
          )}

          {activeRoute === 'admin' && currentUser.user_role === 'Owner' && (
            <SystemAdminView currentUser={currentUser} />
          )}
        </main>
      </div>
    </div>
  );
}
