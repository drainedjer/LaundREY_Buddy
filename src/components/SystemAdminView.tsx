import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  LockOpen,
  RotateCcw,
  Save,
  Upload,
  UserPlus,
} from 'lucide-react';
import { apiRequest, getAuthToken } from '../lib/api';
import { formatDateTime, formatPeso } from '../lib/format';
import type { AuditLog, BackupSummary, PublicUser, ServiceRate, UserRole } from '../types';

type AdminTab = 'users' | 'backups' | 'rates' | 'audit';

export function SystemAdminView({ currentUser }: { currentUser: PublicUser }) {
  const [tab, setTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [backups, setBackups] = useState<BackupSummary[]>([]);
  const [rates, setRates] = useState<ServiceRate[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  // Add User Form
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Staff');
  const [creatingUser, setCreatingUser] = useState(false);

  // Rate Drafts
  const [rateDrafts, setRateDrafts] = useState<Record<number, { rate: string; min: string }>>({});

  async function loadAdminData() {
    setLoading(true);
    setError('');
    try {
      const [uRes, bRes, rRes, aRes] = await Promise.all([
        apiRequest<{ users: PublicUser[] }>('/api/admin/users'),
        apiRequest<{ backups: BackupSummary[] }>('/api/admin/backups'),
        apiRequest<{ rates: ServiceRate[] }>('/api/rates'),
        apiRequest<{ logs: AuditLog[] }>('/api/admin/audit-logs'),
      ]);
      setUsers(uRes.users);
      setBackups(bRes.backups);
      setRates(rRes.rates);
      setAuditLogs(aRes.logs);

      const drafts: Record<number, { rate: string; min: string }> = {};
      for (const r of rRes.rates) {
        drafts[r.rate_id] = {
          rate: String(r.rate_per_kg),
          min: String(r.min_weight_kg),
        };
      }
      setRateDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load system administration data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAdminData();
  }, []);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreatingUser(true);
    try {
      const res = await apiRequest<{ user: PublicUser }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newFullName.trim(),
          username: newUsername.trim().toLowerCase(),
          password: newPassword,
          user_role: newRole,
        }),
      });
      setUsers((prev) => [...prev, res.user]);
      setNewFullName('');
      setNewUsername('');
      setNewPassword('');
      setNotice(`Account '${res.user.username}' created for ${res.user.full_name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create user.');
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleToggleUserStatus(user: PublicUser) {
    setError('');
    setNotice('');
    const nextStatus = user.account_status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await apiRequest<{ user: PublicUser }>(`/api/admin/users/${user.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status: nextStatus }),
      });
      setUsers((prev) => prev.map((u) => (u.user_id === user.user_id ? res.user : u)));
      setNotice(`User '${user.username}' marked as ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    }
  }

  async function handleUnlockUser(user: PublicUser) {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ user: PublicUser }>(`/api/admin/users/${user.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ unlock: true }),
      });
      setUsers((prev) => prev.map((u) => (u.user_id === user.user_id ? res.user : u)));
      setNotice(`Account '${user.username}' unlocked.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlock account.');
    }
  }

  async function handleCreateBackup() {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ backup: BackupSummary }>('/api/admin/backups', {
        method: 'POST',
      });
      setBackups((prev) => [res.backup, ...prev]);
      setNotice(`Database backup ${res.backup.filename} created successfully.`);
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup creation failed.');
    }
  }

  async function handleDownloadBackup(filename: string) {
    const token = getAuthToken();
    const res = await fetch(`/api/admin/backups/${encodeURIComponent(filename)}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError('Failed to download backup file.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleRestoreFromServer(filename: string) {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        restored_counts: { customers: number; orders: number; payments: number };
      }>('/api/admin/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      setNotice(
        `Restored ${res.restored_counts.customers} customers, ${res.restored_counts.orders} orders, and ${res.restored_counts.payments} payments from ${filename}.`,
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore backup.');
    }
  }

  async function handleRestoreUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await apiRequest<{
        ok: boolean;
        restored_counts: { customers: number; orders: number; payments: number };
      }>('/api/admin/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ snapshot: parsed }),
      });
      setNotice(
        `Restored ${res.restored_counts.customers} customers and ${res.restored_counts.orders} orders from uploaded file.`,
      );
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleSaveRate(rateId: number) {
    const draft = rateDrafts[rateId];
    if (!draft) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/rates/${rateId}`, {
        method: 'PUT',
        body: JSON.stringify({
          rate_per_kg: Number(draft.rate),
          min_weight_kg: Number(draft.min),
        }),
      });
      setNotice('Service rate updated.');
      await loadAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update rate.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900">
            System Administration
          </h2>
          <p className="text-xs text-slate-500">
            Manage authorized accounts, service pricing, database backups, and audit logs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              ['users', 'User Accounts'],
              ['backups', 'Database Backup'],
              ['rates', 'Service Rates'],
              ['audit', 'Audit Trail'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {loading && users.length === 0 ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading administration panel...</div>
      ) : tab === 'users' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <UserPlus className="w-4 h-4 text-blue-600" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-slate-900">
                Add Staff or Owner Account
              </h3>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="e.g., Annaliza DeCastro"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g., staff1"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Password (min. 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Staff">Staff (Laundry Operations)</option>
                  <option value="Owner">Owner (Full Admin &amp; Reports)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingUser}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {creatingUser ? 'Creating...' : 'Create User Account'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Registered System Accounts
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{u.full_name}</div>
                        <div className="font-mono text-xs text-slate-500">{u.username}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{u.user_role}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {u.is_locked ? (
                          <span className="text-red-700">Locked (5 failed attempts)</span>
                        ) : u.account_status === 'Active' ? (
                          <span className="text-emerald-700">Active</span>
                        ) : (
                          <span className="text-slate-500">Inactive</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {u.is_locked && (
                            <button
                              type="button"
                              onClick={() => void handleUnlockUser(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                            >
                              <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Unlock</span>
                            </button>
                          )}
                          {u.user_id !== currentUser.user_id && (
                            <button
                              type="button"
                              onClick={() => void handleToggleUserStatus(u)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              {u.account_status === 'Active' ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : tab === 'backups' ? (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Database className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Database Backup &amp; Recovery
                </h3>
                <p className="text-xs text-slate-500">
                  Create snapshots of all customer records, laundry orders, payments, and user accounts.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore from File</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreUpload}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={() => void handleCreateBackup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Backup Now</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Saved Backup Snapshots
              </h3>
            </div>
            {backups.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No manual backups created yet. Click &ldquo;Create Backup Now&rdquo; to generate your first snapshot.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Backup File</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4">Records</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {backups.map((b) => (
                      <tr key={b.backup_id}>
                        <td className="py-3 px-4 font-mono text-xs text-slate-900">
                          {b.filename}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {formatDateTime(b.created_at)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                          {b.counts.customers} customers · {b.counts.orders} orders · {b.counts.payments} payments
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDownloadBackup(b.filename)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Download</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRestoreFromServer(b.filename)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Restore</span>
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
        </div>
      ) : tab === 'rates' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Laundry Service Pricing Rules
            </h3>
            <p className="text-xs text-slate-500">
              Configure PHP per kilogram rates and minimum load thresholds used during order intake
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Laundry Type</th>
                  <th className="py-3 px-4">Service Type</th>
                  <th className="py-3 px-4">Rate (PHP/kg)</th>
                  <th className="py-3 px-4">Min Load (kg)</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rates.map((r) => {
                  const draft = rateDrafts[r.rate_id] ?? {
                    rate: String(r.rate_per_kg),
                    min: String(r.min_weight_kg),
                  };
                  return (
                    <tr key={r.rate_id}>
                      <td className="py-3 px-4 font-medium text-slate-900">{r.laundry_type}</td>
                      <td className="py-3 px-4 text-slate-700">{r.service_type}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          step="1"
                          min="1"
                          value={draft.rate}
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [r.rate_id]: { ...draft, rate: e.target.value },
                            }))
                          }
                          aria-label={`Rate for ${r.laundry_type} ${r.service_type}`}
                          className="w-24 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                        />
                        <span className="ml-2 text-xs text-slate-400">
                          ({formatPeso(r.rate_per_kg)})
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          value={draft.min}
                          onChange={(e) =>
                            setRateDrafts((prev) => ({
                              ...prev,
                              [r.rate_id]: { ...draft, min: e.target.value },
                            }))
                          }
                          aria-label={`Minimum weight for ${r.laundry_type} ${r.service_type}`}
                          className="w-20 px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleSaveRate(r.rate_id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-md hover:bg-blue-700 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Save</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-display text-sm font-bold text-slate-900">
              System Audit Trail
            </h3>
            <p className="text-xs text-slate-500">
              Chronological activity log of orders, payments, user changes, and backups
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.map((log) => (
                  <tr key={log.log_id}>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-800">
                      {log.username}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-blue-700">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
