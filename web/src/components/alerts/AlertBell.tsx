import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { can, type Alert } from '@dt/shared';
import { useRole } from '../../store/auth';
import { useLive } from '../../store/live';
import { dateTime, mx } from '../../lib/maintenance';
import { AlertStatusChip, SeverityChip } from '../maintenance/Bits';
import { cx } from '../../lib/controls';

/** Notification panel: counts for everyone, alert details for staff with alerts:view. */
export function AlertBell() {
  const role = useRole();
  const { open, critical, changedAt } = useLive((s) => s.alerts);
  const [show, setShow] = useState(false);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const canView = can(role, 'alerts:view');
  const approver = can(role, 'control:approve');
  const controlsChangedAt = useLive((s) => s.controlsChangedAt);
  const [approvals, setApprovals] = useState(0);
  useEffect(() => {
    if (!show || !approver) return;
    cx.summary().then((s) => setApprovals(s.pending - s.mine)).catch(() => setApprovals(0));
  }, [show, approver, controlsChangedAt]);

  useEffect(() => {
    if (!show || !canView) return;
    mx.alerts({ status: 'unresolved' }).then((a) => setAlerts(a.slice(0, 6))).catch(() => setAlerts([]));
  }, [show, canView, changedAt]);
  useEffect(() => {
    if (!show) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setShow(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setShow(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [show]);

  return (
    <div className="relative" ref={ref}>
      <button className="relative rounded-xl p-2 text-slate-300 hover:bg-ink-800 hover:text-white" onClick={() => setShow((v) => !v)}
        aria-label={`Alerts: ${open} unresolved, ${critical} critical`} aria-expanded={show}>
        <Bell size={18} />
        {open > 0 && (
          <span className={`absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 font-mono text-[10px] font-bold text-ink-950 ${critical ? 'bg-crit' : 'bg-warn'}`}>
            {open > 99 ? '99+' : open}
          </span>
        )}
      </button>
      {show && (
        <div className="panel absolute right-0 top-11 z-40 w-96 max-w-[calc(100vw-2rem)] p-3" style={{ background: "#16191c" }} role="dialog" aria-label="Alerts">
          <div className="flex items-center justify-between">
            <div className="panel-title">Alerts</div>
            <div className="text-xs text-slate-400">{open} unresolved · <span className={critical ? 'text-red-300' : ''}>{critical} critical</span></div>
          </div>
          {approver && approvals > 0 && (
            <Link to="/control" onClick={() => setShow(false)} className="mt-2 block rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-yellow-100 hover:border-warn">
              {approvals} control request{approvals > 1 ? 's' : ''} waiting for your approval
            </Link>
          )}
          {!canView ? (
            <p className="mt-3 text-xs text-slate-400">Alert details are available to staff. {role === 'visitor' && <Link to="/login" className="text-accent hover:underline" onClick={() => setShow(false)}>Sign in</Link>}</p>
          ) : (
            <>
              <ul className="mt-2 max-h-80 space-y-1.5 overflow-y-auto">
                {alerts === null && <li className="text-xs text-slate-500">Loading…</li>}
                {alerts?.length === 0 && <li className="py-3 text-center text-xs text-slate-500">No unresolved alerts.</li>}
                {alerts?.map((a) => (
                  <li key={a.id}>
                    <Link to={`/maintenance?tab=alerts&alert=${a.id}`} onClick={() => setShow(false)} className="block rounded-lg border border-ink-700 bg-ink-900/50 px-3 py-2 hover:border-accent/50">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono text-accent">{a.machineId}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-200">{a.title}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <SeverityChip severity={a.severity} /><AlertStatusChip status={a.status} /><span className="ml-auto font-mono">{dateTime(a.lastSeenAt)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link to="/maintenance?tab=alerts" onClick={() => setShow(false)} className="mt-2 block text-center text-xs text-accent hover:underline">Open the alert list</Link>
            </>
          )}
          <p className="mt-2 text-[10px] text-slate-600">Alerts on this site are raised from simulated data.</p>
        </div>
      )}
    </div>
  );
}
