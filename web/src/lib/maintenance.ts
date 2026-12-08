import type {
  AiAnswer,
  Alert,
  AlertStatus,
  MachineConfig,
  MaintenanceReport,
  MaintenanceTask,
  Note,
  PriorityEntry,
  PriorityLevel,
  ReportSummary,
  Role,
  SensorKind,
  TaskStatus,
  TaskType,
} from '@dt/shared';
import { api, ApiError } from './api';
import { useAuth } from '../store/auth';

export interface StaffMember { id: string; name: string; role: Role }
export interface AiStatus { mode: 'llm' | 'rule_based'; model: string | null; description: string; suggestions: string[] }

export interface CompareSide {
  id: string;
  name: string;
  type: string;
  state: string | null;
  scenario: { id: string; title: string; phase: string } | null;
  health: { score: number | null; status: 'normal' | 'warning' | 'critical' | 'unavailable'; anomalyRate: number; components: Array<{ label: string; penalty: number; reason: string }> } | null;
  latestAt: string | null;
  priority: PriorityEntry | null;
  headline: string;
  recommendations: AiAnswer['recommendations'];
  historical: Array<{
    datasetId: string;
    name: string;
    readings: number;
    overallRate: number;
    recentRate: number;
    finalHealth: number | null;
    changes: Array<{ key: string; label: string; unit: string; baselineMean: number; recentMean: number; changePercent: number; recentFlags: number }>;
  }>;
  priorAnalysis: MachineConfig['priorAnalysis'] | null;
}
export interface CompareResult {
  a: CompareSide;
  b: CompareSide;
  metrics: Array<{ key: string; label: string; unit: string; kind: SensorKind; comparable: boolean; note: string | null; a: number | null; b: number | null }>;
  attention: { machineId: string | null; text: string; reasons: string[] };
  notes: string[];
}

const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
const qs = (q: Record<string, string | undefined>) => {
  const p = Object.entries(q).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v!)}`);
  return p.length ? `?${p.join('&')}` : '';
};

export const mx = {
  aiStatus: () => api<AiStatus>('/ai/status'),
  examples: () => api<AiAnswer[]>('/ai/examples'),
  ask: (question: string, machineId?: string | null) => post<AiAnswer>('/ai/ask', { question, machineId: machineId ?? null }),

  alerts: (q: { status?: AlertStatus | 'unresolved'; machineId?: string } = {}) => api<Alert[]>(`/alerts${qs(q)}`),
  alert: (id: string) => api<{ alert: Alert; notes: Note[]; task: MaintenanceTask | null }>(`/alerts/${id}`),
  acknowledge: (id: string, note?: string) => post<Alert>(`/alerts/${id}/acknowledge`, { note }),
  alertNote: (id: string, text: string) => post<Note>(`/alerts/${id}/notes`, { text }),
  resolve: (id: string, resolution: string) => post<Alert>(`/alerts/${id}/resolve`, { resolution }),
  assign: (id: string, userId: string | null) => post<Alert>(`/alerts/${id}/assign`, { userId }),
  taskFromAlert: (id: string, body: { type?: TaskType; priority?: PriorityLevel; assigneeId?: string | null; dueDate?: string | null } = {}) =>
    post<MaintenanceTask>(`/alerts/${id}/task`, body),
  reportProblem: (machineId: string, description: string, severity: 'warning' | 'critical') => post<Alert>('/alerts/report', { machineId, description, severity }),

  tasks: (q: { status?: TaskStatus | 'active'; machineId?: string } = {}) => api<MaintenanceTask[]>(`/tasks${qs(q)}`),
  task: (id: string) => api<{ task: MaintenanceTask; notes: Note[]; alert: Alert | null }>(`/tasks/${id}`),
  createTask: (body: { machineId: string; title: string; description?: string; type: TaskType; priority: PriorityLevel; assigneeId?: string | null; dueDate?: string | null; reportId?: string | null; origin?: 'manual' | 'ai' }) =>
    post<MaintenanceTask>('/tasks', body),
  updateTask: (id: string, patch: Partial<Pick<MaintenanceTask, 'status' | 'priority' | 'assigneeId' | 'dueDate' | 'findings' | 'title' | 'description'>>) =>
    api<MaintenanceTask>(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  taskNote: (id: string, text: string) => post<Note>(`/tasks/${id}/notes`, { text }),

  staff: () => api<StaffMember[]>('/staff'),
  priorities: () => api<{ rules: string[]; ranking: PriorityEntry[] }>('/priorities'),

  reports: (machineId?: string) => api<ReportSummary[]>(`/reports${qs({ machineId })}`),
  report: (id: string) => api<MaintenanceReport>(`/reports/${id}`),
  createReport: (body: { machineId: string; source?: 'live' | 'historical'; datasetId?: string; cursor?: number; answerId?: string }) =>
    post<MaintenanceReport>('/reports', body),
  compare: (a: string, b: string) => api<CompareResult>(`/compare${qs({ a, b })}`),
};

/** Downloads the PDF with the user's token (a plain link would not carry it). */
export async function downloadReportPdf(id: string, machineId: string) {
  const token = useAuth.getState().token;
  const base = import.meta.env.VITE_API_URL ?? '';
  const res = await fetch(`${base}/api/reports/${id}/pdf`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new ApiError(res.status, 'The PDF could not be generated.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `${id}-${machineId}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const PRIORITY_STYLE: Record<PriorityLevel, { label: string; className: string; hex: string }> = {
  urgent: { label: 'Urgent', className: 'border-crit/60 bg-crit/10 text-red-300', hex: '#ff2e63' },
  high: { label: 'High', className: 'border-orange-400/60 bg-orange-400/10 text-orange-300', hex: '#fb923c' },
  medium: { label: 'Medium', className: 'border-warn/50 bg-warn/10 text-yellow-200', hex: '#ff6b1a' },
  low: { label: 'Low', className: 'border-ink-500 bg-ink-800/80 text-slate-300', hex: '#64748b' },
};

export const SEVERITY_STYLE: Record<'warning' | 'critical', { label: string; className: string }> = {
  warning: { label: 'Warning', className: 'border-warn/50 bg-warn/10 text-yellow-200' },
  critical: { label: 'Critical', className: 'border-crit/60 bg-crit/10 text-red-300' },
};

export const ALERT_STATUS_STYLE: Record<AlertStatus, { label: string; className: string }> = {
  open: { label: 'Open', className: 'border-accent/50 bg-accent/10 text-cyan-200' },
  acknowledged: { label: 'Acknowledged', className: 'border-electric/50 bg-electric/10 text-blue-200' },
  resolved: { label: 'Resolved', className: 'border-ok/40 bg-ok/10 text-green-300' },
};

export const TASK_STATUS_STYLE: Record<TaskStatus, { label: string; className: string }> = {
  open: { label: 'Open', className: 'border-accent/50 bg-accent/10 text-cyan-200' },
  in_progress: { label: 'In progress', className: 'border-electric/50 bg-electric/10 text-blue-200' },
  completed: { label: 'Completed', className: 'border-ok/40 bg-ok/10 text-green-300' },
  cancelled: { label: 'Cancelled', className: 'border-ink-500 bg-ink-800/80 text-slate-400' },
};

export const TASK_TYPES: TaskType[] = ['inspection', 'repair', 'lubrication', 'replacement', 'adjustment', 'other'];
export const PRIORITIES: PriorityLevel[] = ['urgent', 'high', 'medium', 'low'];

export const SOURCE_STYLE: Record<string, { label: string; className: string; title: string }> = {
  SIMULATION: { label: 'SIMULATION', className: 'border-accent/40 text-cyan-300', title: 'Value from the live simulation' },
  HISTORICAL: { label: 'RECORDED', className: 'border-electric/50 text-blue-300', title: 'Value from a recorded dataset' },
  REPORTED: { label: 'REPORTED', className: 'border-violet-400/50 text-violet-300', title: 'Figure reported by an earlier analysis or in the source file' },
  SYSTEM: { label: 'SYSTEM', className: 'border-ink-500 text-slate-400', title: 'Site records (alerts, tasks)' },
};

export const dateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString([], { hour12: false, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';

export const errorText = (e: unknown) => (e instanceof ApiError ? [e.message, ...e.details].join(' ') : 'Something went wrong. Please try again.');
