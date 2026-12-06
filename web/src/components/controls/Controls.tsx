import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertOctagon, Check, Lock, Pause, Play, RotateCcw, ShieldCheck, Square, X } from 'lucide-react';
import {
  actionAllowedFrom, can, CONTROL_ACTIONS, PERMISSIONS, ROLE_LABELS,
  type ControlAction, type ControlRequest, type ControlStatus, type MachineConfig,
} from '@dt/shared';
import { useAuth, useRole } from '../../store/auth';
import { useLive } from '../../store/live';
import { useSite } from '../../store/site';
import { StatePill } from '../ui/badges';
import { CONTROL_STATUS_STYLE, cx } from '../../lib/controls';
import { dateTime, errorText } from '../../lib/maintenance';
import { Empty, ErrorLine, Modal } from '../maintenance/Bits';

export const ACTION_ICON: Record<ControlAction, typeof Play> = { start: Play, stop: Square, pause: Pause, restart: RotateCcw };

export const ControlStatusChip = ({ status }: { status: ControlStatus }) => (
  <span className={`chip whitespace-nowrap ${CONTROL_STATUS_STYLE[status].className}`}>{CONTROL_STATUS_STYLE[status].label}</span>
);

/** Required wherever controls appear: the website is never an emergency stop. */
export function EmergencyInfo({ compact = false }: { compact?: boolean }) {
  return (
    <section className="panel border-crit/40 p-4 text-sm text-slate-300" aria-label="Emergency response information">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-red-300">
        <AlertOctagon size={15} /> Emergency response information
      </div>
      <p className="mt-2">
        <strong className="text-white">This website is not an emergency stop.</strong> Its controls change only the simulated Digital Twin and are
        never sent to physical equipment or PLCs.
      </p>
      {!compact && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-400">
          <li>In a real emergency, use the physical emergency-stop devices at the machine and follow the site’s safety procedures.</li>
          <li>Alert the responsible shift supervisor and keep people clear of moving parts.</li>
          <li>Approval in this demonstration can take time; it is not designed for situations that need an immediate stop.</li>
        </ul>
      )}
    </section>
  );
}

/** Keeps a request list fresh: refetches when the realtime stream signals a change. */
export function useControlRequests(q: { status?: ControlStatus | 'open'; machineId?: string; limit?: number }, enabled: boolean) {
  const changedAt = useLive((s) => s.controlsChangedAt);
  const [list, setList] = useState<ControlRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(q);
  const reload = useCallback(() => {
    if (!enabled) return;
    cx.requests(JSON.parse(key)).then((r) => { setList(r); setError(null); }).catch((e) => setError(errorText(e)));
  }, [key, enabled]);
  useEffect(reload, [reload, changedAt]);
  return { list, error, reload };
}

/** Confirmation dialog for a control request, with the reason the approver will read. */
export function RequestDialog({ machine, action, onClose, onDone }: { machine: MachineConfig; action: ControlAction; onClose: () => void; onDone: (r: ControlRequest) => void }) {
  const state = useSite((s) => s.states[machine.id]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = CONTROL_ACTIONS[action];
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await cx.request(machine.id, action, reason));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Request: ${meta.label} ${machine.id}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div className="rounded-lg border border-violet-400/40 bg-violet-400/10 px-3 py-2 text-xs text-violet-100">
          Simulation only. If approved, this changes the simulated state of <strong>{machine.name}</strong> from{' '}
          <strong>{state?.state ?? 'unknown'}</strong> to <strong>{action === 'restart' ? 'stopped, then running' : meta.result}</strong>. No command is sent to real equipment.
        </div>
        <p className="text-slate-400">The request waits until a supervisor or administrator other than you approves it. Every step is recorded in the audit history.</p>
        <label className="block">
          <span className="text-xs text-slate-400">Reason (shown to the approver)</span>
          <textarea className="input mt-1 h-24" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000}
            placeholder={action === 'stop' ? 'e.g. Unusual noise from the drive end; inspection needed' : 'Why is this needed?'} autoFocus />
        </label>
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || reason.trim().length < 3} onClick={submit}>{busy ? 'Sending…' : 'Submit request'}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Approve (with an optional comment) or reject (with a required reason). */
export function DecisionDialog({ request, decision, onClose, onDone }: { request: ControlRequest; decision: 'approve' | 'reject'; onClose: () => void; onDone: () => void }) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = CONTROL_ACTIONS[request.action].label;
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      if (decision === 'approve') await cx.approve(request.id, comment.trim() || undefined);
      else await cx.reject(request.id, comment);
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal title={`${decision === 'approve' ? 'Approve' : 'Reject'} ${label} for ${request.machineId}?`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-ink-600 bg-ink-900/50 p-3 text-xs">
          <dt className="text-slate-500">Requested by</dt><dd className="text-slate-200">{request.requestedByName}</dd>
          <dt className="text-slate-500">When</dt><dd className="font-mono text-slate-300">{dateTime(request.requestedAt)}</dd>
          <dt className="text-slate-500">Reason</dt><dd className="text-slate-200">{request.reason}</dd>
        </dl>
        {decision === 'approve' && (
          <p className="rounded-lg border border-violet-400/40 bg-violet-400/10 px-3 py-2 text-xs text-violet-100">
            Approving applies the change to the simulated machine at once. Nothing is sent to physical equipment.
          </p>
        )}
        <label className="block">
          <span className="text-xs text-slate-400">{decision === 'approve' ? 'Comment (optional)' : 'Reason for rejecting (shown to the requester)'}</span>
          <textarea className="input mt-1 h-20" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} autoFocus />
        </label>
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Back</button>
          <button className={decision === 'approve' ? 'btn-primary' : 'btn-ghost border-crit/50 text-red-200 hover:bg-crit/10'} disabled={busy || (decision === 'reject' && comment.trim().length < 3)} onClick={go}>
            {busy ? 'Saving…' : decision === 'approve' ? 'Approve and apply' : 'Reject request'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** One request with the actions the signed-in user may take on it. */
export function RequestRow({ r, showMachine = true, onChanged }: { r: ControlRequest; showMachine?: boolean; onChanged: () => void }) {
  const role = useRole();
  const me = useAuth((s) => s.user?.id);
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const Icon = ACTION_ICON[r.action];
  const canDecide = r.status === 'pending' && can(role, 'control:approve') && r.requestedById !== me;
  const canCancel = r.status === 'pending' && (r.requestedById === me || can(role, 'control:approve'));
  return (
    <li className="rounded-xl border border-ink-700 bg-ink-900/50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Icon size={14} className="text-accent" />
        <span className="font-semibold text-white">{CONTROL_ACTIONS[r.action].label}</span>
        {showMachine && <Link to={`/machines/${r.machineId}`} className="font-mono text-xs text-accent hover:underline">{r.machineId}</Link>}
        <ControlStatusChip status={r.status} />
        <span className="ml-auto font-mono text-[11px] text-slate-500">{r.id}</span>
      </div>
      <p className="mt-1.5 text-sm text-slate-300">{r.reason}</p>
      <div className="mt-1.5 text-[11px] text-slate-500">
        Requested by {r.requestedByName} · {dateTime(r.requestedAt)}{r.stateAtRequest && ` · machine was ${r.stateAtRequest}`}
      </div>
      {r.decidedByName && (
        <div className="mt-1 text-[11px] text-slate-400">
          {r.status === 'rejected' ? 'Rejected' : 'Approved'} by {r.decidedByName} · {dateTime(r.decidedAt)}{r.decisionComment && <>: “{r.decisionComment}”</>}
        </div>
      )}
      {r.result && <div className="mt-1 text-[11px] text-slate-400">{r.result}</div>}
      {r.requestedById === me && r.status === 'pending' && !canDecide && (
        <div className="mt-1 text-[11px] text-yellow-200/80">Waiting for another approver.</div>
      )}
      {(canDecide || canCancel) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {canDecide && <button className="btn-primary px-3 py-1 text-xs" onClick={() => setDecision('approve')}><Check size={13} /> Approve</button>}
          {canDecide && <button className="btn-ghost px-3 py-1 text-xs" onClick={() => setDecision('reject')}><X size={13} /> Reject</button>}
          {canCancel && (
            <button className="btn-ghost px-3 py-1 text-xs text-slate-400" onClick={() => cx.cancel(r.id).then(onChanged).catch((e) => setError(errorText(e)))}>
              Cancel request
            </button>
          )}
        </div>
      )}
      <ErrorLine error={error} />
      {decision && <DecisionDialog request={r} decision={decision} onClose={() => setDecision(null)} onDone={() => { setDecision(null); onChanged(); }} />}
    </li>
  );
}

function ControlLocked() {
  const role = useRole();
  const who = (PERMISSIONS['control:request'] as readonly string[]).map((r) => ROLE_LABELS[r as keyof typeof ROLE_LABELS]).join(', ');
  return (
    <div className="panel flex flex-wrap items-center gap-3 p-4 text-sm text-slate-400">
      <Lock size={16} className="text-slate-500" />
      <span className="flex-1">Simulated machine controls are available to: {who}.</span>
      {role === 'visitor' && <Link to="/login" className="btn-ghost py-1.5 text-xs">Sign in</Link>}
    </div>
  );
}

/** Action buttons for one machine, each opening the confirmation dialog. */
export function ActionButtons({ machine, onRequested, openRequest }: { machine: MachineConfig; onRequested: (r: ControlRequest) => void; openRequest: ControlRequest | null }) {
  const user = useAuth((s) => s.user);
  const state = useSite((s) => s.states[machine.id]);
  const [action, setAction] = useState<ControlAction | null>(null);
  const access = !user?.machineAccess || user.machineAccess.includes(machine.id);
  if (!access) {
    return <p className="text-sm text-slate-400"><Lock size={13} className="mr-1 inline" />Your account does not have control access to {machine.id}. An administrator can grant it.</p>;
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(CONTROL_ACTIONS) as ControlAction[]).map((a) => {
          const Icon = ACTION_ICON[a];
          const allowed = actionAllowedFrom(a, state?.state) && !openRequest;
          const why = openRequest ? `Request ${openRequest.id} is still open` : !allowed ? `Not available while the machine is ${state?.state}` : `Request ${CONTROL_ACTIONS[a].label.toLowerCase()} (needs approval)`;
          return (
            <button key={a} className="btn-ghost px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40" disabled={!allowed} title={why} onClick={() => setAction(a)}>
              <Icon size={14} /> {CONTROL_ACTIONS[a].label}
            </button>
          );
        })}
      </div>
      {openRequest && <p className="mt-2 text-xs text-yellow-200/80">Request {openRequest.id} ({CONTROL_ACTIONS[openRequest.action].label}) is {openRequest.status}. A new request can be made once it is decided or cancelled.</p>}
      {action && <RequestDialog machine={machine} action={action} onClose={() => setAction(null)} onDone={(r) => { setAction(null); onRequested(r); }} />}
    </>
  );
}

/** The Machine Controls tab on a machine's dashboard. */
export function MachineControlPanel({ machine }: { machine: MachineConfig }) {
  const role = useRole();
  const state = useSite((s) => s.states[machine.id]);
  const canSee = can(role, 'control:request') || can(role, 'control:approve');
  const { list, error, reload } = useControlRequests({ machineId: machine.id, limit: 20 }, canSee);
  const open = list?.find((r) => r.status === 'pending' || r.status === 'approved') ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-4">
        <section className="panel p-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="panel-title flex-1">Simulated operating state</div>
            {state && <StatePill state={state.state} />}
          </div>
          {state?.note && <p className="mt-2 text-xs text-slate-400">{state.note}</p>}
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-violet-400/40 bg-violet-400/10 px-3 py-2 text-xs text-violet-100">
            <ShieldCheck size={14} className="mt-0.5 shrink-0" />
            Controls on this website act on the simulation only. Each request needs approval from a supervisor or administrator other than the requester.
          </p>
          <div className="mt-4">
            {can(role, 'control:request') ? <ActionButtons machine={machine} openRequest={open} onRequested={reload} /> : <ControlLocked />}
          </div>
        </section>
        <EmergencyInfo />
      </div>
      <section className="panel p-4">
        <div className="panel-title">Control requests for {machine.id}</div>
        {!canSee ? (
          <p className="mt-3 text-sm text-slate-500">Requests are visible to staff with control permissions.</p>
        ) : (
          <>
            <ErrorLine error={error} />
            {list === null && !error && <p className="mt-3 text-sm text-slate-500">Loading…</p>}
            {list?.length === 0 && <div className="mt-3"><Empty>No control requests for this machine yet.</Empty></div>}
            <ul className="mt-3 space-y-2">{list?.map((r) => <RequestRow key={r.id} r={r} showMachine={false} onChanged={reload} />)}</ul>
            {!can(role, 'control:approve') && <p className="mt-2 text-[11px] text-slate-500">You see your own requests.</p>}
          </>
        )}
      </section>
    </div>
  );
}
