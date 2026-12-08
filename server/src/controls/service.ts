import {
  CONTROL_ACTIONS, actionAllowedFrom, getMachine,
  type ControlAction, type ControlRequest, type ControlStatus, type PublicUser,
} from '@dt/shared';
import { getDb, transaction } from '../db';
import { newId } from '../maintenance/ids';
import { getState, setOperatingState } from '../machines/stateStore';
import { hasMachineAccess } from '../auth/users';
import { audit } from '../audit';

/**
 * Simulated machine control with supervisor approval.
 *
 * An operator (or supervisor/admin) asks for Start, Stop, Pause or Restart. Nothing changes until a
 * different person with the control:approve permission approves it. Approval applies the change to the
 * simulated machine state only: no command is ever sent to physical equipment or a PLC.
 */

interface Row {
  id: string;
  machine_id: string;
  action: ControlAction;
  reason: string;
  status: ControlStatus;
  requested_by: string;
  requested_by_name: string;
  requested_at: string;
  state_at_request: string | null;
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_comment: string | null;
  completed_at: string | null;
  result: string | null;
}

const toRequest = (r: Row): ControlRequest => ({
  id: r.id, machineId: r.machine_id, action: r.action, reason: r.reason, status: r.status,
  requestedById: r.requested_by, requestedByName: r.requested_by_name, requestedAt: r.requested_at,
  stateAtRequest: (r.state_at_request as ControlRequest['stateAtRequest']) ?? null,
  decidedById: r.decided_by, decidedByName: r.decided_by_name, decidedAt: r.decided_at, decisionComment: r.decision_comment,
  completedAt: r.completed_at, result: r.result,
});

export class ControlError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** How long a simulated restart stays stopped before running again. */
export const restartDelayMs = () => Number(process.env.SIM_RESTART_DELAY_MS ?? 8000);

const listeners = new Set<() => void>();
export const onControlsChange = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const changed = () => { for (const l of listeners) l(); };

const now = () => new Date().toISOString();
const get = (id: string) => getDb().prepare('SELECT * FROM control_requests WHERE id = ?').get(id) as Row | undefined;

export function getRequest(id: string): ControlRequest | null {
  const r = get(id);
  return r ? toRequest(r) : null;
}

export function listRequests(f: { status?: ControlStatus | 'open'; machineId?: string; requestedBy?: string; limit?: number } = {}): ControlRequest[] {
  const where: string[] = [];
  const args: string[] = [];
  if (f.status === 'open') where.push("status IN ('pending','approved')");
  else if (f.status) { where.push('status = ?'); args.push(f.status); }
  if (f.machineId) { where.push('machine_id = ?'); args.push(f.machineId); }
  if (f.requestedBy) { where.push('requested_by = ?'); args.push(f.requestedBy); }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  return (getDb().prepare(`SELECT * FROM control_requests ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY requested_at DESC LIMIT ${limit}`)
    .all(...args) as unknown as Row[]).map(toRequest);
}

export function pendingCount(): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM control_requests WHERE status = 'pending'").get() as { n: number }).n;
}

/** Why an action cannot be requested for a machine right now, or null if it can. */
export function actionBlocker(machineId: string, action: ControlAction): string | null {
  const state = getState(machineId);
  if (!state) return 'Unknown machine';
  if (state.state === 'offline') return 'The machine is offline in the simulation';
  if (!actionAllowedFrom(action, state.state)) return `${CONTROL_ACTIONS[action].label} is not available while the machine is ${state.state}`;
  return null;
}

export function createRequest(user: PublicUser, input: { machineId: string; action: ControlAction; reason: string }): ControlRequest {
  const machine = getMachine(input.machineId);
  if (!machine) throw new ControlError('Unknown machine', 404);
  if (!hasMachineAccess(user, machine.id)) throw new ControlError(`You do not have control access to ${machine.id}`, 403);
  const blocker = actionBlocker(machine.id, input.action);
  if (blocker) throw new ControlError(blocker, 409);
  const dup = getDb().prepare("SELECT id FROM control_requests WHERE machine_id = ? AND status IN ('pending','approved')").get(machine.id) as { id: string } | undefined;
  if (dup) throw new ControlError(`Request ${dup.id} for ${machine.id} is still open; it must be decided or cancelled first`, 409);
  const id = newId('CTL');
  getDb().prepare(`INSERT INTO control_requests (id, machine_id, action, reason, status, requested_by, requested_by_name, requested_at, state_at_request)
                   VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)`)
    .run(id, machine.id, input.action, input.reason.trim(), user.id, user.name, now(), getState(machine.id)!.state);
  audit(user, 'control.request', { type: 'control', id }, `Requested ${CONTROL_ACTIONS[input.action].label} for ${machine.id}`,
    { machineId: machine.id, action: input.action, reason: input.reason.trim() });
  changed();
  return getRequest(id)!;
}

function decide(user: PublicUser, id: string, decision: 'approved' | 'rejected', comment: string | null, direct = false): Row {
  return transaction(() => {
    const r = get(id);
    if (!r) throw new ControlError('Request not found', 404);
    if (r.status !== 'pending') throw new ControlError(`This request is already ${r.status}`, 409);
    // Four-eyes rule: nobody approves or rejects their own request.
    // A direct action by an approver is the one recorded exception (see directAction).
    if (r.requested_by === user.id && !direct) throw new ControlError('You cannot decide on your own request; another approver must review it', 403);
    const t = now();
    getDb().prepare('UPDATE control_requests SET status = ?, decided_by = ?, decided_by_name = ?, decided_at = ?, decision_comment = ? WHERE id = ?')
      .run(decision, user.id, user.name, t, comment, id);
    getDb().prepare('INSERT INTO approval_decisions (id, request_id, decision, decider_id, decider_name, comment, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(newId('DEC'), id, decision, user.id, user.name, comment, t);
    return get(id)!;
  });
}

function finish(id: string, status: 'completed' | 'failed', result: string): void {
  getDb().prepare('UPDATE control_requests SET status = ?, completed_at = ?, result = ? WHERE id = ?').run(status, now(), result, id);
}

/**
 * A supervisor or administrator applies an action at once, from the site view. It is still
 * stored as a control request (decided by the same person, marked direct) and audited, and it
 * still changes only the simulated Digital Twin. Operators keep the four-eyes workflow.
 */
export function directAction(user: PublicUser, input: { machineId: string; action: ControlAction; reason: string }): ControlRequest {
  const r = createRequest(user, input);
  return approveRequest(user, r.id, 'Direct action by an approver (no second approval)', true);
}

/** Approves a pending request and applies it to the simulation. */
export function approveRequest(user: PublicUser, id: string, comment: string | null, direct = false): ControlRequest {
  const r = decide(user, id, 'approved', comment, direct);
  const label = CONTROL_ACTIONS[r.action].label;
  if (direct) {
    audit(user, 'control.direct', { type: 'control', id }, `${label} for ${r.machine_id} applied directly by ${user.name} (approver, no second approval)`,
      { machineId: r.machine_id, action: r.action, reason: r.reason });
  } else {
    audit(user, 'control.approve', { type: 'control', id }, `Approved ${label} for ${r.machine_id} (requested by ${r.requested_by_name})`,
      { machineId: r.machine_id, action: r.action, comment });
  }

  // The machine may have changed state since the request was made.
  const blocker = actionBlocker(r.machine_id, r.action);
  if (blocker) {
    finish(id, 'failed', `Not applied: ${blocker.charAt(0).toLowerCase()}${blocker.slice(1)}.`);
    audit('system', 'control.failed', { type: 'control', id }, `${label} for ${r.machine_id} was not applied: ${blocker}`, { machineId: r.machine_id });
    changed();
    return getRequest(id)!;
  }

  const before = getState(r.machine_id)!.state;
  const note = direct ? `Simulated: ${label.toLowerCase()} by ${user.name} (${id})` : `Simulated: ${label.toLowerCase()} approved by ${user.name} (${id})`;
  if (r.action === 'restart') {
    setOperatingState(r.machine_id, 'stopped', `Simulated: restarting (${id})`);
    changed();
    setTimeout(() => {
      try {
        const cur = get(id);
        if (cur?.status !== 'approved') return;
        if (getState(r.machine_id)?.state !== 'stopped') {
          finish(id, 'failed', 'Not completed: the machine state changed during the restart.');
        } else {
          setOperatingState(r.machine_id, 'running', note);
          finish(id, 'completed', `Simulated machine state changed from ${before} to stopped, then running.`);
          audit('system', 'control.complete', { type: 'control', id }, `Restart of ${r.machine_id} completed in the simulation`, { machineId: r.machine_id });
        }
        changed();
      } catch (e) {
        console.error('[controls] restart completion failed', e);
      }
    }, restartDelayMs()).unref?.();
    return getRequest(id)!;
  }

  const result = CONTROL_ACTIONS[r.action].result;
  setOperatingState(r.machine_id, result, note);
  finish(id, 'completed', `Simulated machine state changed from ${before} to ${result}.`);
  audit('system', 'control.complete', { type: 'control', id }, `${label} of ${r.machine_id} applied in the simulation (${before} → ${result})`,
    { machineId: r.machine_id, from: before, to: result });
  changed();
  return getRequest(id)!;
}

export function rejectRequest(user: PublicUser, id: string, comment: string): ControlRequest {
  const r = decide(user, id, 'rejected', comment);
  audit(user, 'control.reject', { type: 'control', id }, `Rejected ${CONTROL_ACTIONS[r.action].label} for ${r.machine_id} (requested by ${r.requested_by_name})`,
    { machineId: r.machine_id, action: r.action, comment });
  changed();
  return getRequest(id)!;
}

/** The requester (or an approver) withdraws a pending request. */
export function cancelRequest(user: PublicUser, id: string, canApprove: boolean): ControlRequest {
  const r = get(id);
  if (!r) throw new ControlError('Request not found', 404);
  if (r.requested_by !== user.id && !canApprove) throw new ControlError('Only the requester can cancel this request', 403);
  if (r.status !== 'pending') throw new ControlError(`This request is already ${r.status}`, 409);
  getDb().prepare("UPDATE control_requests SET status = 'cancelled', completed_at = ? WHERE id = ?").run(now(), id);
  audit(user, 'control.cancel', { type: 'control', id }, `Cancelled ${CONTROL_ACTIONS[r.action].label} request for ${r.machine_id}`, { machineId: r.machine_id });
  changed();
  return getRequest(id)!;
}

/** On startup: a restart interrupted by a server restart cannot finish, so it is marked failed. */
export function recoverInterrupted(): void {
  const rows = getDb().prepare("SELECT id, machine_id FROM control_requests WHERE status = 'approved'").all() as Array<{ id: string; machine_id: string }>;
  for (const r of rows) {
    finish(r.id, 'failed', 'Not completed: the server restarted while the simulated action was in progress.');
    audit('system', 'control.failed', { type: 'control', id: r.id }, `Request ${r.id} for ${r.machine_id} interrupted by a server restart`, { machineId: r.machine_id });
  }
}
