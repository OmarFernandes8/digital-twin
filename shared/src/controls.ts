/**
 * Simulated machine control, approvals, staff accounts, audit history and settings.
 * Control actions change only the simulated machine state; nothing reaches real equipment.
 */
import type { OperatingState, Role } from './types';

export type ControlAction = 'start' | 'stop' | 'pause' | 'restart';
export type ControlStatus = 'pending' | 'approved' | 'rejected' | 'completed' | 'cancelled' | 'failed';

export const CONTROL_ACTIONS: Record<ControlAction, { label: string; from: OperatingState[]; result: OperatingState }> = {
  start: { label: 'Start', from: ['stopped', 'paused'], result: 'running' },
  stop: { label: 'Stop', from: ['running', 'paused'], result: 'stopped' },
  pause: { label: 'Pause', from: ['running'], result: 'paused' },
  restart: { label: 'Restart', from: ['running', 'paused', 'stopped'], result: 'running' },
};

/** Whether an action makes sense from the machine's current operating state. */
export function actionAllowedFrom(action: ControlAction, state: OperatingState | undefined): boolean {
  return !!state && CONTROL_ACTIONS[action].from.includes(state);
}

export interface ControlRequest {
  id: string;
  machineId: string;
  action: ControlAction;
  reason: string;
  status: ControlStatus;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  stateAtRequest: OperatingState | null;
  decidedById: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  completedAt: string | null;
  /** What happened when the approved action was applied to the simulation. */
  result: string | null;
}

export interface ApprovalDecision {
  id: string;
  requestId: string;
  decision: 'approved' | 'rejected';
  deciderId: string;
  deciderName: string;
  comment: string | null;
  decidedAt: string;
}

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  /** Machines an operator may request controls for; null means all machines. */
  machineAccess: string[] | null;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface AuditEvent {
  id: number;
  at: string;
  actorId: string | null;
  actorName: string;
  actorRole: Role | 'system';
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  details: Record<string, unknown> | null;
}

export interface StaffActivity {
  userId: string;
  name: string;
  role: Role;
  active: boolean;
  lastLoginAt: string | null;
  lastActionAt: string | null;
  actions7d: number;
  recent: AuditEvent[];
}

export interface SystemSettings {
  /** Cycle the built-in simulated faults automatically. */
  autoFaults: boolean;
  /** 'auto' uses the language model when configured; 'rules' forces rule-based answers. */
  aiMode: 'auto' | 'rules';
}

export interface ScenarioInfo {
  id: string;
  machineId: string;
  title: string;
  description: string;
}

export interface ScenarioStatus {
  scenarios: ScenarioInfo[];
  active: { id: string; machineId: string; title: string; phase: 'developing' | 'present' | 'recovering'; manual: boolean; startedBy: string | null } | null;
  autoFaults: boolean;
}
