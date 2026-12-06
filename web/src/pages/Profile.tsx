import { Navigate } from 'react-router-dom';
import { Check, X } from 'lucide-react';
import { can, PERMISSIONS, ROLE_LABELS, type Permission } from '@dt/shared';
import { useAuth } from '../store/auth';

export function Profile() {
  const user = useAuth((s) => s.user);
  if (!user) return <Navigate to="/login" replace />;
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel p-6">
        <div className="panel-title">Profile</div>
        <div className="mt-2 text-xl font-semibold text-white">{user.name}</div>
        <div className="text-sm text-slate-400">{user.email} · {ROLE_LABELS[user.role]}</div>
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
    </div>
  );
}
