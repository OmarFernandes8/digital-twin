/**
 * Types shared by alerts, maintenance tasks, priorities, the AI assistant and reports.
 */

export type AlertSeverity = 'warning' | 'critical';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type AlertSource = 'simulation' | 'operator';

export interface Alert {
  id: string;
  machineId: string;
  /** Sensor that triggered the alert, '*health' for a low health score, '*report' for an operator report. */
  sensorKey: string;
  category: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  source: AlertSource;
  status: AlertStatus;
  /** Whether the triggering condition is still present. */
  active: boolean;
  createdAt: string;
  lastSeenAt: string;
  clearedAt: string | null;
  occurrences: number;
  value: number | null;
  peakValue: number | null;
  unit: string;
  /** The threshold, baseline or model evidence the value was compared with. */
  evidence: string;
  suggestedAction: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  assignedTo: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolution: string | null;
  taskId: string | null;
  createdBy: string | null;
}

export interface Note {
  id: string;
  entityType: 'alert' | 'task';
  entityId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export type TaskType = 'inspection' | 'repair' | 'lubrication' | 'replacement' | 'adjustment' | 'other';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';

export interface MaintenanceTask {
  id: string;
  machineId: string;
  title: string;
  description: string;
  type: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
  assigneeId: string | null;
  alertId: string | null;
  reportId: string | null;
  origin: 'manual' | 'alert' | 'ai';
  dueDate: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  completedBy: string | null;
  /** What was found or done, recorded on completion. */
  findings: string | null;
}

export type PriorityLevel = 'urgent' | 'high' | 'medium' | 'low';

export interface PriorityEntry {
  machineId: string;
  rank: number;
  /** 0–100, higher means inspect sooner. */
  score: number;
  level: PriorityLevel;
  reasons: string[];
  healthScore: number | null;
  openAlerts: { warning: number; critical: number };
  historical: { datasetId: string; recentRate: number; finalHealth: number | null } | null;
}

export interface EvidenceItem {
  machineId: string;
  sensorKey: string | null;
  label: string;
  value: string;
  /** Threshold, baseline or comparison the value is judged against. */
  reference: string;
  /** Time of the reading, or the dataset position, in words. */
  when: string;
  source: 'SIMULATION' | 'HISTORICAL' | 'REPORTED' | 'SYSTEM';
}

export interface AgentStep {
  step: string;
  detail: string;
  tool?: string;
}

export interface AiAnswer {
  id: string;
  question: string;
  intent: 'explain' | 'priority' | 'compare' | 'recommend' | 'report' | 'overview';
  mode: 'rule_based' | 'llm';
  model: string | null;
  machineIds: string[];
  headline: string;
  /** Plain-text paragraphs (rule-based) or Markdown (LLM). */
  summary: string[];
  narrative: string | null;
  evidence: EvidenceItem[];
  possibleCauses: Array<{ cause: string; basis: string }>;
  recommendations: Array<{ machineId: string; action: string; priority: PriorityLevel; type: TaskType }>;
  priority: PriorityEntry[];
  limitations: string[];
  steps: AgentStep[];
  notice: string | null;
  /** Set when the question asked for a report and one was generated. */
  reportId: string | null;
  createdAt: string;
}

export interface ReportKpi {
  label: string;
  value: string;
  normal: string;
  status: 'normal' | 'warning' | 'critical' | 'unknown';
}

export interface MaintenanceReport {
  id: string;
  machineId: string;
  machineName: string;
  machineType: string;
  area: string;
  title: string;
  createdAt: string;
  createdBy: string;
  mode: 'rule_based' | 'llm';
  model: string | null;
  dataSource: { mode: 'SIMULATION' | 'HISTORICAL_REPLAY'; description: string; period: string; datasetId: string | null };
  health: { score: number | null; status: string; components: Array<{ label: string; penalty: number; reason: string }> };
  kpis: ReportKpi[];
  anomalies: Array<{ when: string; sensor: string; detector: string; severity: string; message: string }>;
  evidence: EvidenceItem[];
  possibleCauses: Array<{ cause: string; basis: string }>;
  priority: { level: PriorityLevel; score: number; reasons: string[] };
  actions: Array<{ action: string; priority: PriorityLevel; type: TaskType }>;
  narrative: string | null;
  limitations: string[];
}

export interface ReportSummary {
  id: string;
  machineId: string;
  title: string;
  createdAt: string;
  createdBy: string;
  mode: 'rule_based' | 'llm';
  priority: PriorityLevel;
  source: 'SIMULATION' | 'HISTORICAL_REPLAY';
}

export const PRIORITY_META: Record<PriorityLevel, { label: string; order: number }> = {
  urgent: { label: 'Urgent', order: 0 },
  high: { label: 'High', order: 1 },
  medium: { label: 'Medium', order: 2 },
  low: { label: 'Low', order: 3 },
};
