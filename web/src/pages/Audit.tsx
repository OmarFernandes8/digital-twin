import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ROLE_LABELS, type AuditEvent, type StaffActivity } from '@dt/shared';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { AUDIT_GROUPS, cx } from '../lib/controls';
import { dateTime, errorText } from '../lib/maintenance';
import { RequirePermission } from '../components/ui/RequirePermission';
import { Empty, ErrorLine } from '../components/maintenance/Bits';

const roleLabel = (r: string) => (r === 'system' ? 'System' : ROLE_LABELS[r as keyof typeof ROLE_LABELS] ?? r);

function ActionChip({ action }: { action: string }) {
  const group = action.split('.')[0];
  const cls: Record<string, string> = {
    control: 'border-accent/50 text-cyan-200', user: 'border-violet-400/50 text-violet-200', auth: 'border-ink-500 text-slate-300',
    alert: 'border-warn/50 text-yellow-200', task: 'border-electric/50 text-blue-200', scenario: 'border-violet-400/50 text-violet-200',
    settings: 'border-orange-400/50 text-orange-200', data: 'border-ok/40 text-green-300', report: 'border-ok/40 text-green-300',
  };
  return <span className={`chip whitespace-nowrap bg-ink-900/60 font-mono text-[10px] ${cls[group] ?? 'border-ink-500 text-slate-300'}`}>{action}</span>;
}

function AuditLog() {
  const [params, setParams] = useSearchParams();
  const machines = useSite((s) => s.machines);
  const controlsChangedAt = useLive((s) => s.controlsChangedAt);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(params.get('q') ?? '');
  const action = params.get('action') ?? '';
  const machineId = params.get('machine') ?? '';
  const actorId = params.get('actor') ?? '';
  const q = params.get('q') ?? '';
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  useEffect(() => {
    cx.audit({ action, machineId, actorId, q, limit: 100 })
      .then((e) => { setEvents(e); setMore(e.length === 100); setError(null); })
      .catch((e) => setError(errorText(e)));
  }, [action, machineId, actorId, q, controlsChangedAt]);

  const loadMore = async () => {
    if (!events?.length) return;
    const next = await cx.audit({ action, machineId, actorId, q, limit: 100, before: events[events.length - 1].id });
    setEvents([...events, ...next]);
    setMore(next.length === 100);
  };

  return (
    <section className="panel p-4">
      <div className="panel-title">Audit history</div>
      <p className="mt-1 text-xs text-slate-500">Append-only record of sign-ins, control requests and decisions, user and settings changes, alerts, tasks, imports, reports and scenarios.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <select className="input w-auto py-1.5 text-sm" value={action} onChange={(e) => set('action', e.target.value)} aria-label="Action">
          {AUDIT_GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
        </select>
        <select className="input w-auto py-1.5 text-sm" value={machineId} onChange={(e) => set('machine', e.target.value)} aria-label="Machine">
          <option value="">All machines</option>
          {machines.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
        </select>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); set('q', text.trim()); }}>
          <input className="input py-1.5 text-sm" placeholder="Search summary or person" value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn-ghost py-1.5 text-sm">Search</button>
        </form>
        {actorId && <button className="chip border-accent/50 text-cyan-200" onClick={() => set('actor', '')}>Person filter on · clear</button>}
      </div>
      <ErrorLine error={error} />
      {events?.length === 0 && <div className="mt-3"><Empty>No events match these filters.</Empty></div>}
      {events && events.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-[11px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-2 pr-3 font-medium">Time</th><th className="py-2 pr-3 font-medium">Person</th><th className="py-2 pr-3 font-medium">Action</th><th className="py-2 font-medium">Summary</th></tr>
            </thead>
            <tbody className="divide-y divide-ink-700">
              {events.map((e) => (
                <tr key={e.id} className="align-top">
                  <td className="whitespace-nowrap py-2 pr-3 font-mono text-[11px] text-slate-400">{dateTime(e.at)}</td>
                  <td className="whitespace-nowrap py-2 pr-3">
                    {e.actorId ? <button className="text-left text-slate-200 hover:text-accent" onClick={() => set('actor', e.actorId!)}>{e.actorName}</button> : <span className="text-slate-400">{e.actorName}</span>}
                    <div className="text-[11px] text-slate-500">{roleLabel(e.actorRole)}</div>
                  </td>
                  <td className="py-2 pr-3"><ActionChip action={e.action} /></td>
                  <td className="py-2 text-slate-300">{e.summary}
                    {typeof e.details?.reason === 'string' && <div className="text-[11px] text-slate-500">Reason: {e.details.reason}</div>}
                    {typeof e.details?.comment === 'string' && <div className="text-[11px] text-slate-500">Comment: {e.details.comment}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {more && <button className="btn-ghost mt-3 w-full text-sm" onClick={loadMore}>Load older events</button>}
        </div>
      )}
    </section>
  );
}

function ActivitySummary() {
  const [rows, setRows] = useState<StaffActivity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setParams] = useSearchParams();
  useEffect(() => { cx.activity().then(setRows).catch((e) => setError(errorText(e))); }, []);
  return (
    <section className="panel p-4">
      <div className="panel-title">Staff activity</div>
      <ErrorLine error={error} />
      <ul className="mt-3 space-y-2">
        {rows?.map((r) => (
          <li key={r.userId} className={`rounded-xl border border-ink-700 bg-ink-900/50 p-3 ${r.active ? '' : 'opacity-50'}`}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <button className="font-medium text-white hover:text-accent" onClick={() => setParams({ actor: r.userId }, { replace: true })}>{r.name}</button>
              <span className="text-xs text-slate-500">{roleLabel(r.role)}{!r.active && ' · deactivated'}</span>
              <span className="ml-auto text-xs text-slate-400">{r.actions7d} action{r.actions7d === 1 ? '' : 's'} in 7 days</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">Last sign-in {r.lastLoginAt ? dateTime(r.lastLoginAt) : 'never'} · last action {r.lastActionAt ? dateTime(r.lastActionAt) : 'none'}</div>
            {r.recent.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-400">
                {r.recent.slice(0, 3).map((e) => <li key={e.id} className="truncate">· {e.summary}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Audit() {
  return (
    <RequirePermission permission="audit:view">
      <div className="mx-auto max-w-7xl space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Audit &amp; Activity</h1>
          <p className="text-sm text-slate-400">Who did what and when. Control requests are also listed on <Link to="/control" className="text-accent hover:underline">Machine Control</Link>.</p>
        </div>
        <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
          <AuditLog />
          <ActivitySummary />
        </div>
      </div>
    </RequirePermission>
  );
}
