import type { MaintenanceReport, ReportSummary } from '@dt/shared';
import { getDb } from '../db';

export function saveReport(r: MaintenanceReport): void {
  getDb()
    .prepare('INSERT INTO ai_reports (id, machine_id, title, created_at, created_by, mode, priority, source, report_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(r.id, r.machineId, r.title, r.createdAt, r.createdBy, r.mode, r.priority.level, r.dataSource.mode, JSON.stringify(r));
}

export function getReport(id: string): MaintenanceReport | null {
  const row = getDb().prepare('SELECT report_json FROM ai_reports WHERE id = ?').get(id) as { report_json: string } | undefined;
  return row ? (JSON.parse(row.report_json) as MaintenanceReport) : null;
}

export function listReports(q: { machineId?: string; limit?: number } = {}): ReportSummary[] {
  const where = q.machineId ? 'WHERE machine_id = ?' : '';
  const args = q.machineId ? [q.machineId] : [];
  const rows = getDb()
    .prepare(`SELECT id, machine_id, title, created_at, created_by, mode, priority, source FROM ai_reports ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...args, Math.min(q.limit ?? 100, 500)) as Array<Record<string, string>>;
  return rows.map((r) => ({
    id: r.id,
    machineId: r.machine_id,
    title: r.title,
    createdAt: r.created_at,
    createdBy: r.created_by,
    mode: r.mode as ReportSummary['mode'],
    priority: r.priority as ReportSummary['priority'],
    source: r.source as ReportSummary['source'],
  }));
}
