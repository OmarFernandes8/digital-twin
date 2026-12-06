import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FlaskConical, Play, Square } from 'lucide-react';
import { can, type ControlStatus, type ScenarioStatus } from '@dt/shared';
import { useAuth, useRole } from '../store/auth';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { cx } from '../lib/controls';
import { errorText } from '../lib/maintenance';
import { StatePill } from '../components/ui/badges';
import { RequirePermissionAny } from '../components/ui/RequirePermission';
import { ActionButtons, EmergencyInfo, RequestRow, useControlRequests } from '../components/controls/Controls';
import { Empty, ErrorLine } from '../components/maintenance/Bits';

const FILTERS: Array<{ value: ControlStatus | 'open' | ''; label: string }> = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'failed', label: 'Not applied' },
];

function ApprovalQueue() {
  const me = useAuth((s) => s.user?.id);
  const { list, error, reload } = useControlRequests({ status: 'pending' }, true);
  const others = list?.filter((r) => r.requestedById !== me) ?? [];
  const own = list?.filter((r) => r.requestedById === me) ?? [];
  return (
    <section className="panel p-4">
      <div className="flex items-center gap-2">
        <div className="panel-title flex-1">Waiting for your approval</div>
        {list && <span className="chip border-warn/50 bg-warn/10 text-yellow-200">{others.length} pending</span>}
      </div>
      <ErrorLine error={error} />
      {list && others.length === 0 && <div className="mt-3"><Empty>No requests are waiting for a decision.</Empty></div>}
      <ul className="mt-3 space-y-2">{others.map((r) => <RequestRow key={r.id} r={r} onChanged={reload} />)}</ul>
      {own.length > 0 && <p className="mt-3 text-xs text-slate-500">{own.length} of your own pending request{own.length > 1 ? 's' : ''} must be decided by another approver.</p>}
    </section>
  );
}

function NewRequest() {
  const machines = useSite((s) => s.machines);
  const states = useSite((s) => s.states);
  const user = useAuth((s) => s.user);
  const allowed = machines.filter((m) => !user?.machineAccess || user.machineAccess.includes(m.id));
  const [machineId, setMachineId] = useState('');
  const { list, reload } = useControlRequests({ status: 'open' }, true);
  useEffect(() => { if (!machineId && allowed.length) setMachineId(allowed[0].id); }, [allowed, machineId]);
  const machine = machines.find((m) => m.id === machineId);
  const open = list?.find((r) => r.machineId === machineId) ?? null;
  return (
    <section className="panel p-4">
      <div className="panel-title">New control request</div>
      {user?.machineAccess && <p className="mt-1 text-xs text-slate-500">Your account can request controls for {user.machineAccess.join(', ')}.</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select className="input w-auto" value={machineId} onChange={(e) => setMachineId(e.target.value)} aria-label="Machine">
          {allowed.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
        </select>
        {machine && states[machine.id] && <StatePill state={states[machine.id].state} />}
        {machine && <Link to={`/machines/${machine.id}`} className="text-xs text-accent hover:underline">Open dashboard</Link>}
      </div>
      {machine && <div className="mt-3"><ActionButtons machine={machine} openRequest={open} onRequested={reload} /></div>}
    </section>
  );
}

function RequestHistory() {
  const role = useRole();
  const [status, setStatus] = useState<ControlStatus | 'open' | ''>('');
  const { list, error, reload } = useControlRequests({ status: status || undefined, limit: 100 }, true);
  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="panel-title flex-1">{can(role, 'control:approve') ? 'All control requests' : 'Your control requests'}</div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.value} onClick={() => setStatus(f.value)}
              className={`rounded-lg px-2.5 py-1 text-xs ${status === f.value ? 'bg-accent/15 text-white ring-1 ring-accent/40' : 'text-slate-400 hover:text-white'}`}>{f.label}</button>
          ))}
        </div>
      </div>
      <ErrorLine error={error} />
      {list?.length === 0 && <div className="mt-3"><Empty>No requests match.</Empty></div>}
      <ul className="mt-3 space-y-2">{list?.map((r) => <RequestRow key={r.id} r={r} onChanged={reload} />)}</ul>
    </section>
  );
}

/** Staff choose a demonstration condition; it is injected into the simulation and labelled everywhere. */
function ScenarioSelector() {
  const machines = useSite((s) => s.machines);
  const states = useSite((s) => s.states);
  const tick = useLive((s) => s.lastMessageAt);
  const [status, setStatus] = useState<ScenarioStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // Refresh roughly every 10 s from the stream's ticks so the phase stays current.
  const bucket = tick ? Math.floor(tick / 10_000) : 0;
  useEffect(() => { cx.scenarios().then(setStatus).catch((e) => setError(errorText(e))); }, [bucket]);
  const run = async (fn: () => Promise<ScenarioStatus>, id: string) => {
    setBusy(id);
    setError(null);
    try { setStatus(await fn()); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  };
  const active = status?.active;
  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <FlaskConical size={16} className="text-violet-300" />
        <div className="panel-title flex-1">Demonstration scenario selector</div>
        {status && <span className="text-[11px] text-slate-500">Automatic fault cycle: {status.autoFaults ? 'on' : 'off'}</span>}
      </div>
      <p className="mt-1 text-xs text-slate-400">
        Injects a simulated condition into one machine so alerts, health scores and the AI analysis can be demonstrated. It develops over 90 s,
        holds for 10 minutes and then recovers. These are not real faults and are labelled as simulated everywhere.
      </p>
      {active && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-violet-400/40 bg-violet-400/10 px-3 py-2 text-sm text-violet-100">
          <span className="flex-1"><strong>{active.title}</strong> on <span className="font-mono">{active.machineId}</span> · {active.phase}
            {active.manual ? ` · started by ${active.startedBy}` : ' · automatic cycle'}</span>
          {active.manual && active.phase !== 'recovering' && (
            <button className="btn-ghost px-3 py-1 text-xs" disabled={busy !== null} onClick={() => run(cx.stopScenario, 'stop')}><Square size={12} /> Stop and recover</button>
          )}
        </div>
      )}
      <ErrorLine error={error} />
      <ul className="mt-3 grid gap-2 md:grid-cols-2">
        {status?.scenarios.map((s) => {
          const m = machines.find((x) => x.id === s.machineId);
          const running = states[s.machineId]?.state === 'running';
          const isActive = active?.id === s.id;
          return (
            <li key={s.id} className={`flex flex-col rounded-xl border p-3 ${isActive ? 'border-violet-400/60 bg-violet-400/5' : 'border-ink-700 bg-ink-900/50'}`}>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono text-accent">{s.machineId}</span>
                <span className="truncate text-slate-500">{m?.name}</span>
              </div>
              <div className="mt-1 text-sm font-medium text-white">{s.title.replace(/^Simulated /, '').replace(/^./, (c) => c.toUpperCase())}</div>
              <p className="mt-1 flex-1 text-xs text-slate-400">{s.description}</p>
              <div className="mt-2 flex items-center gap-2">
                <button className="btn-ghost px-3 py-1 text-xs disabled:opacity-40" disabled={busy !== null || !running || isActive}
                  title={!running ? `${s.machineId} is not running` : undefined} onClick={() => run(() => cx.startScenario(s.id), s.id)}>
                  <Play size={12} /> {isActive ? 'Running' : busy === s.id ? 'Starting…' : 'Start'}
                </button>
                {!running && <span className="text-[11px] text-slate-500">Machine is {states[s.machineId]?.state ?? 'unavailable'}</span>}
              </div>
            </li>
          );
        })}
      </ul>
      {active && <p className="mt-2 text-[11px] text-slate-500">Starting another scenario replaces the one started from the selector.</p>}
    </section>
  );
}

export function Control() {
  const role = useRole();
  const canRequest = can(role, 'control:request');
  const canApprove = can(role, 'control:approve');
  return (
    <RequirePermissionAny permissions={['control:request', 'control:approve', 'scenarios:run']}>
      <div className="mx-auto max-w-6xl space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-white">Machine Control</h1>
          <p className="text-sm text-slate-400">Simulated Start, Stop, Pause and Restart with approval, and demonstration scenarios. Nothing here reaches physical equipment.</p>
        </div>
        {(canRequest || canApprove) && <EmergencyInfo compact />}
        <div className="grid gap-4 lg:grid-cols-2">
          {canApprove && <ApprovalQueue />}
          {canRequest && <NewRequest />}
        </div>
        {can(role, 'scenarios:run') && <ScenarioSelector />}
        {(canRequest || canApprove) && <RequestHistory />}
      </div>
    </RequirePermissionAny>
  );
}
