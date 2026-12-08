import type {
  AuditEvent, ControlAction, ControlRequest, ControlStatus, PublicUser, Role, ScenarioStatus, StaffActivity, StaffUser, SystemSettings,
} from '@dt/shared';
import { api } from './api';

const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const qs = (q: Record<string, string | number | undefined>) => {
  const p = Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return p.length ? `?${p.join('&')}` : '';
};

export type StaffRole = Exclude<Role, 'visitor'>;

export const cx = {
  requests: (q: { status?: ControlStatus | 'open'; machineId?: string; limit?: number } = {}) => api<ControlRequest[]>(`/controls${qs(q)}`),
  summary: () => api<{ pending: number; mine: number }>('/controls/summary'),
  request: (machineId: string, action: ControlAction, reason: string) => post<ControlRequest>('/controls', { machineId, action, reason }),
  direct: (machineId: string, action: ControlAction, reason?: string) => post<ControlRequest>('/controls/direct', { machineId, action, reason }),
  approve: (id: string, comment?: string) => post<ControlRequest>(`/controls/${id}/approve`, { comment }),
  reject: (id: string, comment: string) => post<ControlRequest>(`/controls/${id}/reject`, { comment }),
  cancel: (id: string) => post<ControlRequest>(`/controls/${id}/cancel`),

  scenarios: () => api<ScenarioStatus>('/scenarios'),
  startScenario: (id: string) => post<ScenarioStatus>(`/scenarios/${id}/start`),
  stopScenario: () => post<ScenarioStatus>('/scenarios/stop'),

  users: () => api<StaffUser[]>('/admin/users'),
  createUser: (body: { name: string; email: string; role: StaffRole; password: string; machineAccess: string[] | null }) => post<StaffUser>('/admin/users', body),
  updateUser: (id: string, body: Partial<{ name: string; role: StaffRole; active: boolean; machineAccess: string[] | null }>) => patch<StaffUser>(`/admin/users/${id}`, body),
  resetPassword: (id: string, password: string) => post<{ ok: true }>(`/admin/users/${id}/password`, { password }),
  changePassword: (current: string, next: string) => post<{ token: string }>('/auth/password', { current, next }),
  me: () => api<{ user: PublicUser }>('/auth/me'),

  audit: (q: { actorId?: string; action?: string; machineId?: string; q?: string; from?: string; to?: string; before?: number; limit?: number } = {}) =>
    api<AuditEvent[]>(`/audit${qs(q)}`),
  activity: () => api<StaffActivity[]>('/staff/activity'),
  settings: () => api<SystemSettings>('/settings'),
  updateSettings: (body: Partial<SystemSettings>) => patch<SystemSettings>('/settings', body),
};

export const CONTROL_STATUS_STYLE: Record<ControlStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'border-warn/50 bg-warn/10 text-yellow-200' },
  approved: { label: 'Approved · applying', className: 'border-electric/50 bg-electric/10 text-blue-200' },
  rejected: { label: 'Rejected', className: 'border-crit/50 bg-crit/10 text-red-300' },
  completed: { label: 'Completed', className: 'border-ok/40 bg-ok/10 text-green-300' },
  cancelled: { label: 'Cancelled', className: 'border-ink-500 bg-ink-800/80 text-slate-400' },
  failed: { label: 'Not applied', className: 'border-orange-400/50 bg-orange-400/10 text-orange-200' },
};

/** Groups of audit actions for the filter menu. */
export const AUDIT_GROUPS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All actions' },
  { value: 'auth.', label: 'Sign-in' },
  { value: 'control.', label: 'Machine control' },
  { value: 'user.', label: 'User management' },
  { value: 'alert.', label: 'Alerts' },
  { value: 'task.', label: 'Maintenance tasks' },
  { value: 'scenario.', label: 'Scenarios' },
  { value: 'data.', label: 'Data imports' },
  { value: 'report.', label: 'Reports' },
  { value: 'settings.', label: 'Settings' },
];
