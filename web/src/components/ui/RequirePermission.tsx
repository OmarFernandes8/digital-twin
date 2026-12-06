import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { can, ROLE_LABELS, PERMISSIONS, type Permission } from '@dt/shared';
import { useRole } from '../../store/auth';

/** Client-side gate for UX only. The API enforces the same permission. */
export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  return <RequirePermissionAny permissions={[permission]}>{children}</RequirePermissionAny>;
}

/** Allows the page when the role holds any of the permissions. */
export function RequirePermissionAny({ permissions, children }: { permissions: Permission[]; children: ReactNode }) {
  const role = useRole();
  if (permissions.some((p) => can(role, p))) return <>{children}</>;
  const allowed = [...new Set(permissions.flatMap((p) => PERMISSIONS[p] as readonly string[]))].map((r) => ROLE_LABELS[r as keyof typeof ROLE_LABELS]);
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="panel max-w-md p-8 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-ink-500 bg-ink-800 text-accent">
          <Lock size={20} />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-white">Staff access required</h2>
        <p className="mt-2 text-sm text-slate-400">
          This area is available to: {allowed.join(', ')}.
        </p>
        {role === 'visitor' ? (
          <Link to="/login" className="btn-primary mt-5">Sign in as staff</Link>
        ) : (
          <p className="mt-4 text-xs text-slate-500">You are signed in as {ROLE_LABELS[role]}.</p>
        )}
      </div>
    </div>
  );
}
