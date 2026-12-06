import type { Alert, AlertStatus } from '@dt/shared';
import { getDb } from '../db';

const COLUMNS: Array<[keyof Alert, string]> = [
  ['id', 'id'], ['machineId', 'machine_id'], ['sensorKey', 'sensor_key'], ['category', 'category'], ['severity', 'severity'],
  ['title', 'title'], ['message', 'message'], ['source', 'source'], ['status', 'status'], ['active', 'active'],
  ['createdAt', 'created_at'], ['lastSeenAt', 'last_seen_at'], ['clearedAt', 'cleared_at'], ['occurrences', 'occurrences'],
  ['value', 'value'], ['peakValue', 'peak_value'], ['unit', 'unit'], ['evidence', 'evidence'], ['suggestedAction', 'suggested_action'],
  ['acknowledgedBy', 'acknowledged_by'], ['acknowledgedAt', 'acknowledged_at'], ['assignedTo', 'assigned_to'],
  ['resolvedBy', 'resolved_by'], ['resolvedAt', 'resolved_at'], ['resolution', 'resolution'], ['taskId', 'task_id'], ['createdBy', 'created_by'],
];
const FIELD = Object.fromEntries(COLUMNS) as Record<keyof Alert, string>;

function toAlert(row: Record<string, unknown>): Alert {
  const a = Object.fromEntries(COLUMNS.map(([k, c]) => [k, row[c]])) as unknown as Alert;
  a.active = Boolean(row.active);
  return a;
}

const toDb = (v: unknown) => (typeof v === 'boolean' ? (v ? 1 : 0) : (v as string | number | null));

export function insertAlert(a: Alert): void {
  getDb()
    .prepare(`INSERT INTO alerts (${COLUMNS.map(([, c]) => c).join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`)
    .run(...COLUMNS.map(([k]) => toDb(a[k])));
}

export function updateAlert(id: string, patch: Partial<Alert>): Alert | null {
  const keys = (Object.keys(patch) as Array<keyof Alert>).filter((k) => k !== 'id');
  if (keys.length) {
    getDb()
      .prepare(`UPDATE alerts SET ${keys.map((k) => `${FIELD[k]} = ?`).join(', ')} WHERE id = ?`)
      .run(...keys.map((k) => toDb(patch[k])), id);
  }
  return getAlert(id);
}

export function getAlert(id: string): Alert | null {
  const row = getDb().prepare('SELECT * FROM alerts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? toAlert(row) : null;
}

export interface AlertQuery {
  status?: AlertStatus | 'unresolved';
  machineId?: string;
  limit?: number;
}

export function listAlerts(q: AlertQuery = {}): Alert[] {
  const where: string[] = [];
  const args: Array<string | number> = [];
  if (q.status === 'unresolved') where.push("status != 'resolved'");
  else if (q.status) {
    where.push('status = ?');
    args.push(q.status);
  }
  if (q.machineId) {
    where.push('machine_id = ?');
    args.push(q.machineId);
  }
  const sql = `SELECT * FROM alerts ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE status WHEN 'resolved' THEN 1 ELSE 0 END, CASE severity WHEN 'critical' THEN 0 ELSE 1 END, last_seen_at DESC LIMIT ?`;
  return (getDb().prepare(sql).all(...args, q.limit ?? 200) as Array<Record<string, unknown>>).map(toAlert);
}

export function alertCounts(): { open: number; critical: number } {
  const r = getDb()
    .prepare("SELECT COUNT(*) AS open, SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) AS critical FROM alerts WHERE status != 'resolved'")
    .get() as { open: number; critical: number | null };
  return { open: r.open, critical: r.critical ?? 0 };
}
