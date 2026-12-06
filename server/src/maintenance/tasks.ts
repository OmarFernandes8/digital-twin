import type { MaintenanceTask, TaskStatus } from '@dt/shared';
import { getDb } from '../db';
import { newId } from './ids';

const COLUMNS: Array<[keyof MaintenanceTask, string]> = [
  ['id', 'id'], ['machineId', 'machine_id'], ['title', 'title'], ['description', 'description'], ['type', 'type'],
  ['priority', 'priority'], ['status', 'status'], ['assigneeId', 'assignee_id'], ['alertId', 'alert_id'], ['reportId', 'report_id'],
  ['origin', 'origin'], ['dueDate', 'due_date'], ['createdBy', 'created_by'], ['createdAt', 'created_at'], ['updatedAt', 'updated_at'],
  ['startedAt', 'started_at'], ['completedAt', 'completed_at'], ['completedBy', 'completed_by'], ['findings', 'findings'],
];
const FIELD = Object.fromEntries(COLUMNS) as Record<keyof MaintenanceTask, string>;
const toTask = (row: Record<string, unknown>) => Object.fromEntries(COLUMNS.map(([k, c]) => [k, row[c]])) as unknown as MaintenanceTask;

export type NewTask = Pick<MaintenanceTask, 'machineId' | 'title' | 'description' | 'type' | 'priority' | 'origin'> &
  Partial<Pick<MaintenanceTask, 'assigneeId' | 'alertId' | 'reportId' | 'dueDate'>>;

export function createTask(input: NewTask, createdBy: string): MaintenanceTask {
  const now = new Date().toISOString();
  const task: MaintenanceTask = {
    id: newId('TSK'),
    status: 'open',
    assigneeId: null,
    alertId: null,
    reportId: null,
    dueDate: null,
    ...input,
    createdBy,
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    completedAt: null,
    completedBy: null,
    findings: null,
  };
  getDb()
    .prepare(`INSERT INTO maintenance_tasks (${COLUMNS.map(([, c]) => c).join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`)
    .run(...COLUMNS.map(([k]) => task[k] as string | null));
  return task;
}

export function getTask(id: string): MaintenanceTask | null {
  const row = getDb().prepare('SELECT * FROM maintenance_tasks WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  return row ? toTask(row) : null;
}

export function updateTask(id: string, patch: Partial<MaintenanceTask>): MaintenanceTask | null {
  const keys = (Object.keys(patch) as Array<keyof MaintenanceTask>).filter((k) => k !== 'id' && k !== 'createdAt' && k !== 'createdBy');
  const full = { ...patch, updatedAt: new Date().toISOString() };
  if (!keys.includes('updatedAt')) keys.push('updatedAt');
  getDb()
    .prepare(`UPDATE maintenance_tasks SET ${keys.map((k) => `${FIELD[k]} = ?`).join(', ')} WHERE id = ?`)
    .run(...keys.map((k) => (full[k] ?? null) as string | null), id);
  return getTask(id);
}

export interface TaskQuery {
  status?: TaskStatus | 'active';
  machineId?: string;
  assigneeId?: string;
  limit?: number;
}

export function listTasks(q: TaskQuery = {}): MaintenanceTask[] {
  const where: string[] = [];
  const args: string[] = [];
  if (q.status === 'active') where.push("status IN ('open','in_progress')");
  else if (q.status) {
    where.push('status = ?');
    args.push(q.status);
  }
  if (q.machineId) {
    where.push('machine_id = ?');
    args.push(q.machineId);
  }
  if (q.assigneeId) {
    where.push('assignee_id = ?');
    args.push(q.assigneeId);
  }
  const sql = `SELECT * FROM maintenance_tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY CASE status WHEN 'in_progress' THEN 0 WHEN 'open' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
             CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
             COALESCE(completed_at, created_at) DESC
    LIMIT ?`;
  return (getDb().prepare(sql).all(...args, q.limit ?? 500) as Array<Record<string, unknown>>).map(toTask);
}
