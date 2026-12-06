import { useEffect, useState } from 'react';
import { KeyRound, Plus, Settings2, UserCheck, UserX } from 'lucide-react';
import { ROLE_LABELS, type StaffUser, type SystemSettings } from '@dt/shared';
import { useAuth } from '../store/auth';
import { useSite } from '../store/site';
import { cx, type StaffRole } from '../lib/controls';
import { dateTime, errorText } from '../lib/maintenance';
import { RequirePermission } from '../components/ui/RequirePermission';
import { ErrorLine, Modal } from '../components/maintenance/Bits';

const ROLES: StaffRole[] = ['operator', 'engineer', 'supervisor', 'admin'];
const ROLE_NOTE: Record<StaffRole, string> = {
  operator: 'Monitors permitted machines, requests simulated controls, reports problems.',
  engineer: 'Analyses machines, manages maintenance, uses the AI assistant, imports data.',
  supervisor: 'Approves or rejects control requests and reviews staff activity.',
  admin: 'Manages users, roles, machine access and system settings.',
};

/** Choose machines an operator may control; "all machines" stores no restriction. */
function AccessPicker({ value, onChange }: { value: string[] | null; onChange: (v: string[] | null) => void }) {
  const machines = useSite((s) => s.machines);
  const all = value === null;
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={all} onChange={(e) => onChange(e.target.checked ? null : [])} /> All machines
      </label>
      {!all && (
        <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-ink-600 p-2 sm:grid-cols-3">
          {machines.map((m) => (
            <label key={m.id} className="flex items-center gap-1.5 text-xs text-slate-300" title={m.name}>
              <input type="checkbox" checked={value.includes(m.id)}
                onChange={(e) => onChange(e.target.checked ? [...value, m.id] : value.filter((x) => x !== m.id))} />
              <span className="font-mono">{m.id}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function NewUserDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', email: '', role: 'operator' as StaffRole, password: '', machineAccess: null as string[] | null });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(null);
    try { await cx.createUser({ ...f, machineAccess: f.role === 'operator' ? f.machineAccess : null }); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal title="New staff account" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="text-xs text-slate-400">Full name</span><input className="input mt-1" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
        <label className="block"><span className="text-xs text-slate-400">Email</span><input className="input mt-1" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="block"><span className="text-xs text-slate-400">Role</span>
          <select className="input mt-1" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as StaffRole })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <span className="mt-1 block text-[11px] text-slate-500">{ROLE_NOTE[f.role]}</span>
        </label>
        {f.role === 'operator' && <div><div className="mb-1 text-xs text-slate-400">Machine access</div><AccessPicker value={f.machineAccess} onChange={(v) => setF({ ...f, machineAccess: v })} /></div>}
        <label className="block"><span className="text-xs text-slate-400">Initial password (at least 8 characters)</span>
          <input className="input mt-1" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !f.name || !f.email || f.password.length < 8} onClick={save}>{busy ? 'Creating…' : 'Create account'}</button>
        </div>
      </div>
    </Modal>
  );
}

function EditUserDialog({ user, onClose, onDone }: { user: StaffUser; onClose: () => void; onDone: () => void }) {
  const me = useAuth((s) => s.user?.id);
  const [role, setRole] = useState<StaffRole>(user.role as StaffRole);
  const [name, setName] = useState(user.name);
  const [access, setAccess] = useState<string[] | null>(user.machineAccess);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const self = user.id === me;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await cx.updateUser(user.id, { name, role, machineAccess: role === 'operator' ? access : null });
      onDone();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const reset = async () => {
    setError(null);
    try { await cx.resetPassword(user.id, password); setPassword(''); setNotice('Password reset. The user is signed out of existing sessions.'); } catch (e) { setError(errorText(e)); }
  };
  return (
    <Modal title={`Edit ${user.name}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <label className="block"><span className="text-xs text-slate-400">Full name</span><input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="text-xs text-slate-400">Role</span>
          <select className="input mt-1" value={role} disabled={self} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          <span className="mt-1 block text-[11px] text-slate-500">{self ? 'You cannot change your own role.' : `${ROLE_NOTE[role]} Changing the role signs the user out.`}</span>
        </label>
        {role === 'operator' && <div><div className="mb-1 text-xs text-slate-400">Machine access for control requests</div><AccessPicker value={access} onChange={setAccess} /></div>}
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || name.trim().length < 2 || (role === 'operator' && access?.length === 0)} onClick={save}>Save changes</button>
        </div>
        <div className="border-t border-ink-700 pt-3">
          <div className="text-xs text-slate-400">Reset password</div>
          <div className="mt-1 flex gap-2">
            <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button className="btn-ghost whitespace-nowrap" disabled={password.length < 8} onClick={reset}><KeyRound size={14} /> Reset</button>
          </div>
          {notice && <p className="mt-1 text-xs text-green-300">{notice}</p>}
        </div>
      </div>
    </Modal>
  );
}

function UserTable() {
  const me = useAuth((s) => s.user?.id);
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<StaffUser | null>(null);
  const [creating, setCreating] = useState(false);
  const load = () => cx.users().then(setUsers).catch((e) => setError(errorText(e)));
  useEffect(() => { void load(); }, []);
  const toggle = async (u: StaffUser) => {
    setError(null);
    try { await cx.updateUser(u.id, { active: !u.active }); await load(); } catch (e) { setError(errorText(e)); }
  };
  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-600 px-4 py-3">
        <div className="flex-1">
          <div className="panel-title">Staff accounts</div>
          <div className="text-xs text-slate-500">Stored in the database with hashed passwords. Permissions are enforced by the server.</div>
        </div>
        <button className="btn-primary py-1.5 text-sm" onClick={() => setCreating(true)}><Plus size={15} /> New account</button>
      </div>
      <div className="px-4"><ErrorLine error={error} /></div>
      {!users && !error && <p className="p-4 text-sm text-slate-400">Loading…</p>}
      {users && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-ink-900/60 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Name</th><th className="px-4 py-2 font-medium">Role</th><th className="px-4 py-2 font-medium">Machine access</th>
                <th className="px-4 py-2 font-medium">Last sign-in</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700">
              {users.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'opacity-50'}>
                  <td className="px-4 py-2.5"><div className="text-white">{u.name}{u.id === me && <span className="ml-1 text-xs text-slate-500">(you)</span>}</div><div className="font-mono text-[11px] text-slate-500">{u.email}</div></td>
                  <td className="px-4 py-2.5">{ROLE_LABELS[u.role]}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{u.machineAccess ? u.machineAccess.join(', ') || 'None' : 'All machines'}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">{u.lastLoginAt ? dateTime(u.lastLoginAt) : 'Never'}</td>
                  <td className="px-4 py-2.5">{u.active ? <span className="chip border-ok/40 bg-ok/10 text-green-300">Active</span> : <span className="chip border-ink-500 text-slate-400">Deactivated</span>}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right">
                    <button className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setEditing(u)}>Edit</button>
                    {u.id !== me && (
                      <button className="btn-ghost ml-1 px-2.5 py-1 text-xs" onClick={() => toggle(u)} title={u.active ? 'Deactivate and sign out' : 'Reactivate'}>
                        {u.active ? <><UserX size={13} /> Deactivate</> : <><UserCheck size={13} /> Reactivate</>}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && <NewUserDialog onClose={() => setCreating(false)} onDone={() => { setCreating(false); void load(); }} />}
      {editing && <EditUserDialog user={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void load(); }} />}
    </section>
  );
}

function SettingsPanel() {
  const [s, setS] = useState<SystemSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { cx.settings().then(setS).catch((e) => setError(errorText(e))); }, []);
  // Optimistic: the control reflects the change at once and reverts if the server refuses it.
  const update = async (patch: Partial<SystemSettings>) => {
    if (!s) return;
    const before = s;
    setError(null);
    setS({ ...s, ...patch });
    try { setS(await cx.updateSettings(patch)); } catch (e) { setS(before); setError(errorText(e)); }
  };
  return (
    <section className="panel p-4">
      <div className="flex items-center gap-2"><Settings2 size={16} className="text-accent" /><div className="panel-title">System settings</div></div>
      <ErrorLine error={error} />
      {s && (
        <div className="mt-3 space-y-4 text-sm">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1" checked={s.autoFaults} onChange={(e) => update({ autoFaults: e.target.checked })} />
            <span><span className="text-white">Automatic simulated fault cycle</span><br />
              <span className="text-xs text-slate-400">Cycles four built-in simulated faults so alerts can be demonstrated without staff action. Scenarios started from the selector still run when this is off.</span></span>
          </label>
          <div>
            <div className="text-white">AI assistant mode</div>
            <div className="mt-1 flex gap-2">
              {(['auto', 'rules'] as const).map((m) => (
                <button key={m} onClick={() => update({ aiMode: m })}
                  className={`rounded-lg px-3 py-1.5 text-xs ${s.aiMode === m ? 'bg-accent/15 text-white ring-1 ring-accent/40' : 'border border-ink-600 text-slate-400 hover:text-white'}`}>
                  {m === 'auto' ? 'Language model when configured' : 'Rule-based only'}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-400">The language model needs an API key on the server. Rule-based answers are always labelled as such.</p>
          </div>
          <p className="text-[11px] text-slate-500">Every change is recorded in the audit history.</p>
        </div>
      )}
    </section>
  );
}

export function Staff() {
  return (
    <RequirePermission permission="users:manage">
      <div className="mx-auto max-w-6xl space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Staff Management</h1>
          <p className="text-sm text-slate-400">Accounts, roles, machine access and system settings. Staff activity and the audit history are under Audit &amp; Activity.</p>
        </div>
        <UserTable />
        <div className="grid gap-4 lg:grid-cols-2">
          <SettingsPanel />
          <section className="panel p-4 text-sm">
            <div className="panel-title">Roles</div>
            <dl className="mt-2 space-y-2">
              {ROLES.map((r) => <div key={r}><dt className="text-white">{ROLE_LABELS[r]}</dt><dd className="text-xs text-slate-400">{ROLE_NOTE[r]}</dd></div>)}
            </dl>
            <p className="mt-3 text-[11px] text-slate-500">Deactivating an account, changing its role or resetting its password signs it out everywhere. At least one active administrator must remain.</p>
          </section>
        </div>
      </div>
    </RequirePermission>
  );
}
