import {
  computeHealth,
  datasetContext,
  getMachine,
  ReadingAnalyzer,
  type AnalysisContext,
  type AnomalyFinding,
  type DatasetPayload,
  type HealthStatus,
} from '@dt/shared';

export type { DatasetPayload } from '@dt/shared';
import { getDb, transaction } from '../db';
import { getDataset, getReports, getRows, listDatasets } from './repository';

/** Bump when detector or health logic changes so stored results are recomputed. */
export const ANALYSIS_VERSION = 3;
/** Rows in the trailing window used for the anomaly rate. */
export const RATE_WINDOW = 60;
/** "Recent" = the last 15% of a dataset, as in the earlier analysis. */
export const RECENT_FRACTION = 0.15;

const cache = new Map<string, DatasetPayload>();

export function invalidate(id?: string): void {
  if (id) cache.delete(id);
  else cache.clear();
}

/** Runs detectors and health scoring over every row in time order and stores the results. */
export function analyzeDataset(id: string): void {
  const summary = getDataset(id);
  if (!summary) throw new Error(`Unknown dataset ${id}`);
  const machine = getMachine(summary.machineId);
  if (!machine) throw new Error(`Unknown machine ${summary.machineId}`);
  const rows = getRows(id);
  const ctx = datasetContext(machine, rows);
  const analyzer = new ReadingAnalyzer(machine, ctx);
  const flagged: boolean[] = [];
  let windowCount = 0;

  transaction(() => {
    const db = getDb();
    db.prepare('DELETE FROM anomalies WHERE dataset_id = ?').run(id);
    db.prepare('DELETE FROM health_assessments WHERE dataset_id = ?').run(id);
    const insA = db.prepare('INSERT INTO anomalies (dataset_id, i, detector, sensor_key, severity, value, reference, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    const insH = db.prepare('INSERT INTO health_assessments (dataset_id, i, score, status, anomaly_rate) VALUES (?, ?, ?, ?, ?)');
    rows.forEach((r, k) => {
      const flag = typeof r.labels?.model_flag === 'number' ? (r.labels.model_flag as number) : null;
      const found = analyzer.analyze(r.values, 'running', flag);
      for (const f of found) insA.run(id, r.i, f.detector, f.sensorKey, f.severity, f.value, f.reference, f.message);
      flagged.push(found.length > 0);
      windowCount += found.length > 0 ? 1 : 0;
      if (k >= RATE_WINDOW && flagged[k - RATE_WINDOW]) windowCount--;
      const rate = windowCount / Math.min(k + 1, RATE_WINDOW);
      const h = computeHealth(machine, r.values, 'running', rate, ctx);
      insH.run(id, r.i, h.score, h.status, rate);
    });
    db.prepare('INSERT OR REPLACE INTO analysis_meta (dataset_id, version, basis, context_json) VALUES (?, ?, ?, ?)').run(
      id, ANALYSIS_VERSION, ctx.basis, JSON.stringify(ctx),
    );
  });
  invalidate(id);
}

/** Analyses any dataset whose stored results are missing or from an older version. */
export function ensureAnalyzed(): void {
  for (const d of listDatasets()) {
    const meta = getDb().prepare('SELECT version FROM analysis_meta WHERE dataset_id = ?').get(d.id) as { version: number } | undefined;
    if (!meta || meta.version !== ANALYSIS_VERSION) analyzeDataset(d.id);
  }
}

export function getDatasetPayload(id: string): DatasetPayload | null {
  const hit = cache.get(id);
  if (hit) return hit;
  const summary = getDataset(id);
  if (!summary) return null;
  const db = getDb();
  const rows = getRows(id);
  const health = (db.prepare('SELECT score, status, anomaly_rate FROM health_assessments WHERE dataset_id = ? ORDER BY i').all(id) as Array<{
    score: number | null; status: HealthStatus; anomaly_rate: number;
  }>).map((h) => ({ score: h.score, status: h.status, rate: Math.round(h.anomaly_rate * 1000) / 1000 }));
  const findings: Record<number, AnomalyFinding[]> = {};
  const byDetector: Record<string, number> = {};
  const bySensor: Record<string, number> = {};
  const list = db.prepare('SELECT i, detector, sensor_key, severity, value, reference, message FROM anomalies WHERE dataset_id = ? ORDER BY i').all(id) as Array<{
    i: number; detector: AnomalyFinding['detector']; sensor_key: string; severity: AnomalyFinding['severity']; value: number; reference: number; message: string;
  }>;
  for (const a of list) {
    (findings[a.i] ??= []).push({ detector: a.detector, sensorKey: a.sensor_key, severity: a.severity, value: a.value, reference: a.reference, message: a.message });
    byDetector[a.detector] = (byDetector[a.detector] ?? 0) + 1;
    bySensor[a.sensor_key] = (bySensor[a.sensor_key] ?? 0) + 1;
  }
  const meta = db.prepare('SELECT basis, context_json FROM analysis_meta WHERE dataset_id = ?').get(id) as { basis: string; context_json: string } | undefined;
  const flaggedIdx = new Set(Object.keys(findings).map(Number));
  const recentFrom = Math.floor(rows.length * (1 - RECENT_FRACTION));
  const recentFlagged = rows.slice(recentFrom).filter((r) => flaggedIdx.has(r.i)).length;
  const payload: DatasetPayload = {
    summary,
    rows,
    health,
    findings,
    stats: {
      flaggedRows: flaggedIdx.size,
      overallRate: rows.length ? flaggedIdx.size / rows.length : 0,
      recentRate: rows.length - recentFrom > 0 ? recentFlagged / (rows.length - recentFrom) : 0,
      recentFrom,
      byDetector,
      bySensor,
      basis: meta?.basis ?? '',
      relations: meta ? (JSON.parse(meta.context_json) as AnalysisContext).relations : [],
      context: meta ? (JSON.parse(meta.context_json) as AnalysisContext) : null,
    },
    reports: getReports(id),
  };
  cache.set(id, payload);
  return payload;
}
