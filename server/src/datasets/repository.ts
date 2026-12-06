import type { DatasetRow, DatasetSummary, ExternalReport } from '@dt/shared';
import { getDb, transaction } from '../db';

interface DatasetDbRow {
  id: string; machine_id: string; name: string; origin: 'seed' | 'import'; source_file: string;
  time_basis: DatasetSummary['timeBasis']; interval_seconds: number | null; row_count: number;
  sensors_json: string; notes_json: string; created_at: string; created_by: string | null;
}

const toSummary = (r: DatasetDbRow): DatasetSummary => ({
  id: r.id, machineId: r.machine_id, name: r.name, origin: r.origin, sourceFile: r.source_file,
  timeBasis: r.time_basis, intervalSeconds: r.interval_seconds, rowCount: r.row_count,
  sensors: JSON.parse(r.sensors_json), notes: JSON.parse(r.notes_json), createdAt: r.created_at, createdBy: r.created_by,
});

export function listDatasets(machineId?: string): DatasetSummary[] {
  const db = getDb();
  const rows = (machineId
    ? db.prepare('SELECT * FROM datasets WHERE machine_id = ? ORDER BY origin DESC, created_at').all(machineId)
    : db.prepare('SELECT * FROM datasets ORDER BY machine_id, origin DESC, created_at').all()) as unknown as DatasetDbRow[];
  return rows.map(toSummary);
}

export function getDataset(id: string): DatasetSummary | null {
  const r = getDb().prepare('SELECT * FROM datasets WHERE id = ?').get(id) as unknown as DatasetDbRow | undefined;
  return r ? toSummary(r) : null;
}

export function getRows(id: string): DatasetRow[] {
  const rows = getDb().prepare('SELECT i, t, ref, values_json, labels_json FROM dataset_rows WHERE dataset_id = ? ORDER BY i').all(id) as Array<{
    i: number; t: number; ref: number | null; values_json: string; labels_json: string | null;
  }>;
  return rows.map((r) => ({ i: r.i, t: r.t, ref: r.ref, values: JSON.parse(r.values_json), ...(r.labels_json ? { labels: JSON.parse(r.labels_json) } : {}) }));
}

export function insertDataset(summary: DatasetSummary, rows: DatasetRow[], reports: ExternalReport[] = []): void {
  transaction(() => {
    const db = getDb();
    db.prepare(
      `INSERT INTO datasets (id, machine_id, name, origin, source_file, time_basis, interval_seconds, row_count, sensors_json, notes_json, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(summary.id, summary.machineId, summary.name, summary.origin, summary.sourceFile, summary.timeBasis, summary.intervalSeconds,
      rows.length, JSON.stringify(summary.sensors), JSON.stringify(summary.notes), summary.createdAt, summary.createdBy);
    const ins = db.prepare('INSERT INTO dataset_rows (dataset_id, i, t, ref, values_json, labels_json) VALUES (?, ?, ?, ?, ?, ?)');
    for (const r of rows) ins.run(summary.id, r.i, r.t, r.ref, JSON.stringify(r.values), r.labels ? JSON.stringify(r.labels) : null);
    const rep = db.prepare('INSERT INTO external_reports (id, dataset_id, start_ref, end_ref, source, status, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const x of reports) rep.run(x.id, summary.id, x.startRef, x.endRef, x.source, x.status, JSON.stringify(x));
  });
}

export function deleteDataset(id: string): void {
  getDb().prepare('DELETE FROM datasets WHERE id = ?').run(id);
}

export function getReports(id: string): ExternalReport[] {
  const rows = getDb().prepare('SELECT payload_json FROM external_reports WHERE dataset_id = ? ORDER BY start_ref').all(id) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(r.payload_json));
}
