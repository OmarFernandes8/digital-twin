import { useEffect, useState } from 'react';
import { ROLE_LABELS, type PublicUser } from '@dt/shared';
import { endpoints } from '../lib/api';
import { RequirePermission } from '../components/ui/RequirePermission';
import { PhasePanel } from '../components/ui/PhasePanel';

function UserTable() {
  const [users, setUsers] = useState<PublicUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    endpoints.users().then(setUsers).catch((e: Error) => setError(e.message));
  }, []);
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-ink-600 px-4 py-3">
        <div className="panel-title">Staff accounts</div>
        <div className="text-xs text-slate-500">Loaded from the admin-only API route. Phase 1 uses seeded demonstration accounts.</div>
      </div>
      {error && <p className="p-4 text-sm text-crit">{error}</p>}
      {!users && !error && <p className="p-4 text-sm text-slate-400">Loading…</p>}
      {users && (
        <table className="w-full text-left text-sm">
          <thead className="bg-ink-900/60 text-[11px] uppercase tracking-wider text-slate-500">
            <tr><th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Email</th><th className="px-4 py-2 font-medium">Role</th></tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {users.map((u) => (
              <tr key={u.id}><td className="px-4 py-2.5 text-white">{u.name}</td><td className="px-4 py-2.5 font-mono text-xs text-slate-400">{u.email}</td><td className="px-4 py-2.5">{ROLE_LABELS[u.role]}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function Staff() {
  return (
    <RequirePermission permission="users:manage">
      <div className="mx-auto max-w-5xl space-y-4">
        <h1 className="text-xl font-semibold text-white">Staff Management</h1>
        <UserTable />
        <PhasePanel phase={5} title="Account administration" items={[
          'Create, deactivate and edit staff accounts in the database',
          'Assign roles and machine access',
          'Audit history of logins, requests and approvals',
          'System settings',
        ]} />
      </div>
    </RequirePermission>
  );
}
