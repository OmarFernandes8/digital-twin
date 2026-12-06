import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { can, PERMISSIONS, ROLE_LABELS, type Permission } from '@dt/shared';
import { useAuth } from '../store/auth';
import { cx } from '../lib/controls';
import { errorText } from '../lib/maintenance';
import { ErrorLine } from '../components/maintenance/Bits';

function ChangePassword() {
  const { user, setSession } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next !== confirm) { setError('The new passwords do not match.'); return; }
    setBusy(true);
    try {
      const { token } = await cx.changePassword(current, next);
      setSession(token, user!);
      setCurrent(''); setNext(''); setConfirm('');
      setDone(true);
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <form className="panel space-y-3 p-6" onSubmit={submit}>
      <div className="panel-title">Change password</div>
      <input className="input" type="password" autoComplete="current-password" placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} />
      <input className="input" type="password" autoComplete="new-password" placeholder="New password (at least 8 characters)" value={next} onChange={(e) => setNext(e.target.value)} />
      <input className="input" type="password" autoComplete="new-password" placeholder="Repeat the new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <ErrorLine error={error} />
      {done && <p className="text-xs text-green-300">Password changed. Your other sessions have been signed out.</p>}
      <button className="btn-primary" disabled={busy || !current || next.length < 8}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}

export function Profile() {
  const user = useAuth((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel p-6">
        <div className="panel-title">Profile</div>
        <div className="mt-2 text-xl font-semibold text-white">{user.name}</div>
        <div className="text-sm text-slate-400">{user.email} · {ROLE_LABELS[user.role]}</div>
        {can(user.role, 'control:request') && (
          <div className="mt-2 text-xs text-slate-500">Control access: {user.machineAccess ? user.machineAccess.join(', ') : 'all machines'}</div>
        )}
      </div>
      <div className="panel p-6">
        <div className="panel-title mb-3">Your permissions (enforced by the server)</div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(PERMISSIONS) as Permission[]).map((p) => {
            const ok = can(user.role, p);
            return (
              <li key={p} className={`flex items-center gap-2 text-sm ${ok ? 'text-slate-200' : 'text-slate-600'}`}>
                {ok ? <Check size={14} className="text-ok" /> : <X size={14} />}
                <span className="font-mono text-xs">{p}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <ChangePassword />
    </div>
  );
}
