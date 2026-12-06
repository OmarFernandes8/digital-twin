import {
  computeHealth,
  DETECTOR_LABELS,
  evaluateSensor,
  getArea,
  getMachine,
  type AiAnswer,
  type DatasetRow,
  type DatasetSummary,
  type DetectorId,
  type EvidenceItem,
  type MachineConfig,
  type MaintenanceReport,
  type PriorityLevel,
  type PublicUser,
  type ReportKpi,
  type SensorDefinition,
  type TaskType,
} from '@dt/shared';
import { liveAnalysis } from '../analysis/live';
import { simulator } from '../simulation/engine';
import { getState } from '../machines/stateStore';
import { getDatasetPayload } from '../datasets/analysis';
import { computePriorities, priorityLevel } from '../maintenance/priority';
import { newId } from '../maintenance/ids';
import { actionPriority, rulesFor, type Direction } from '../ai/knowledge';
import { ask } from '../ai';
import { limitsText } from '../ai/tools';
import { saveReport } from './repository';

export class ReportError extends Error {}

const fmt = (s: SensorDefinition, v: number) => `${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(s.decimals)}${s.unit ? ` ${s.unit}` : ''}`;

function kpisFor(m: MachineConfig, values: Record<string, number | null | undefined>, running: boolean): ReportKpi[] {
  return m.sensors.map((s) => {
    const v = values[s.key];
    const level = evaluateSensor(s, v, running ? 'running' : 'stopped');
    return {
      label: s.label,
      value: typeof v === 'number' ? fmt(s, v) : 'No value',
      normal: limitsText(s) + (s.unitNote ? ` (${s.unitNote})` : ''),
      status: level === 'unknown' ? 'unknown' : level,
    };
  });
}

/** Time of a dataset row in the dataset's own terms (never a made-up calendar date). */
export function rowLabel(summary: DatasetSummary, row: DatasetRow): string {
  if (summary.timeBasis === 'timestamp') return new Date(row.t).toISOString().replace('T', ' ').slice(0, 19);
  if (summary.timeBasis === 'recording') return `Recording ${row.ref ?? row.i + 1}`;
  const days = row.t / 86400;
  return days >= 2 ? `Day ${days.toFixed(1)} of the record` : `${Math.round(row.t)} s into the record`;
}

function header(m: MachineConfig, user: PublicUser) {
  return {
    id: newId('RPT'),
    machineId: m.id,
    machineName: m.name,
    machineType: m.type.replace(/_/g, ' '),
    area: getArea(m.areaId)?.name ?? m.areaId,
    createdAt: new Date().toISOString(),
    createdBy: user.name,
  };
}

/** Report on the live (simulated) stream, written from the assistant's analysis. */
export async function liveReport(machineId: string, user: PublicUser, answer?: AiAnswer): Promise<MaintenanceReport> {
  const m = getMachine(machineId);
  if (!m) throw new ReportError('Unknown machine');
  // Reuse the answer the user saw only when it is about this machine alone.
  const a = answer && answer.machineIds.length === 1 && answer.machineIds[0] === m.id ? answer : await ask(`Generate a maintenance report for ${m.id}`, m.id);
  const r = simulator.latest(m.id);
  const h = liveAnalysis.get(m.id);
  const st = getState(m.id);
  const p = computePriorities((id) => liveAnalysis.get(id)).find((x) => x.machineId === m.id)!;
  const first = simulator.recent(m.id, Math.round(600_000 / simulator.tickMs))[0];
  const report: MaintenanceReport = {
    ...header(m, user),
    title: `Maintenance report: ${m.id} ${m.name}`,
    mode: a.mode,
    model: a.model,
    dataSource: {
      mode: 'SIMULATION',
      description: `Live simulated sensor stream (not physical sensors)${st?.scenario ? `, with the simulated fault "${st.scenario.title}" injected for demonstration` : ''}.`,
      period: first && r ? `${first.ts.slice(0, 10)} ${first.ts.slice(11, 19)} to ${r.ts.slice(11, 19)} UTC (last ${Math.max(1, Math.round((Date.parse(r.ts) - Date.parse(first.ts)) / 60_000))} minutes)` : 'No readings',
      datasetId: null,
    },
    health: { score: h?.score ?? null, status: h?.status ?? 'unavailable', components: (h?.components ?? []).map(({ label, penalty, reason }) => ({ label, penalty, reason })) },
    kpis: r ? kpisFor(m, r.values as Record<string, number | null>, r.state === 'running') : [],
    anomalies: liveAnalysis
      .recentEvents(300)
      .filter((e) => e.machineId === m.id)
      .slice(0, 15)
      .map((e) => ({
        when: e.ts,
        sensor: m.sensors.find((s) => s.key === e.finding.sensorKey)?.label ?? e.finding.sensorKey,
        detector: DETECTOR_LABELS[e.finding.detector as DetectorId] ?? e.finding.detector,
        severity: e.finding.severity,
        message: e.finding.message,
      })),
    evidence: a.evidence.filter((e) => e.machineId === m.id),
    possibleCauses: a.possibleCauses,
    priority: { level: p.level, score: p.score, reasons: p.reasons },
    actions: a.recommendations.filter((x) => x.machineId === m.id).map(({ action, priority, type }) => ({ action, priority, type })),
    narrative: [a.headline, ...a.summary].join('\n\n'),
    limitations: a.limitations,
  };
  saveReport(report);
  return report;
}

/**
 * Report on a recorded dataset up to a point of the replay (default: the end).
 * Uses the rule-based analysis of the recorded rows only, never live values.
 */
export function historicalReport(machineId: string, datasetId: string, cursor: number | undefined, user: PublicUser): MaintenanceReport {
  const m = getMachine(machineId);
  if (!m) throw new ReportError('Unknown machine');
  const payload = getDatasetPayload(datasetId);
  if (!payload || payload.summary.machineId !== m.id) throw new ReportError('Dataset not found for this machine');
  const { summary, rows } = payload;
  if (!rows.length) throw new ReportError('The dataset has no rows');
  const at = Math.max(0, Math.min(rows.length - 1, Math.round(cursor ?? rows.length - 1)));
  const row = rows[at];
  const rowHealth = payload.health[at];
  const ctx = payload.stats.context;
  const components = ctx ? computeHealth(m, row.values, 'running', rowHealth.rate, ctx).components : [];

  // Findings up to the cursor, newest first
  const flagged: Array<{ i: number; f: (typeof payload.findings)[number][number] }> = [];
  for (let i = at; i >= 0 && flagged.length < 200; i--) for (const f of payload.findings[i] ?? []) flagged.push({ i, f });

  // Symptoms: sensors flagged in the last part of the window up to the cursor
  const windowStart = Math.max(0, at - Math.max(30, Math.round(rows.length * 0.15)));
  const recent = flagged.filter((x) => x.i >= windowStart);
  const bySensor = new Map<string, { count: number; high: number; worst: 'warning' | 'critical'; last: typeof recent[number] }>();
  for (const x of recent) {
    const cur = bySensor.get(x.f.sensorKey) ?? { count: 0, high: 0, worst: 'warning' as const, last: x };
    cur.count++;
    if (x.f.value >= x.f.reference) cur.high++;
    if (x.f.severity === 'critical') cur.worst = 'critical';
    bySensor.set(x.f.sensorKey, cur);
  }
  const evidence: EvidenceItem[] = [];
  const causes: MaintenanceReport['possibleCauses'] = [];
  const actions: MaintenanceReport['actions'] = [];
  for (const [key, s] of [...bySensor.entries()].sort((a, b) => b[1].count - a[1].count)) {
    const sensor = m.sensors.find((x) => x.key === key);
    if (!sensor) continue;
    const dir: Direction = s.high >= s.count / 2 ? 'high' : 'low';
    const lr = rows[s.last.i];
    evidence.push({
      machineId: m.id,
      sensorKey: key,
      label: `${sensor.label}: ${s.count} flagged readings between ${rowLabel(summary, rows[windowStart])} and ${rowLabel(summary, row)}`,
      value: fmt(sensor, s.last.f.value),
      reference: `Latest flag: ${s.last.f.message}`,
      when: rowLabel(summary, lr),
      source: 'HISTORICAL',
    });
    const rule = rulesFor(m, sensor, dir);
    for (const c of rule.causes) if (!causes.some((x) => x.cause === c)) causes.push({ cause: c, basis: `${sensor.label} ${dir} in the recorded data` });
    for (const ac of rule.actions) if (!actions.some((x) => x.action === ac.action)) actions.push({ action: ac.action, priority: actionPriority(s.worst), type: ac.type as TaskType });
  }
  if (!actions.length) actions.push({ action: 'No corrective action indicated by the recorded data up to this point: continue routine monitoring.', priority: 'low', type: 'inspection' });

  const reportedEvidence = (payload.reports ?? []).filter((x) => (row.ref ?? row.i) >= x.startRef);
  for (const x of reportedEvidence.slice(-3)) {
    evidence.push({ machineId: m.id, sensorKey: null, label: `Report in the source file (${x.source}, recordings ${x.startRef}–${x.endRef}): ${x.summary}`, value: x.status, reference: 'As provided in the dataset', when: `Recording ${x.startRef}`, source: 'REPORTED' });
  }

  // Priority with the same documented weights as the site ranking (live alerts do not apply)
  const healthPart = rowHealth.score === null ? 0 : Math.min(60, (100 - rowHealth.score) * 0.6);
  const ratePart = Math.min(20, 0.3 * rowHealth.rate * 100);
  const score = Math.round(healthPart + ratePart);
  const level: PriorityLevel = priorityLevel(score);
  const reasons = [
    `Health ${rowHealth.score ?? '—'}/100 at ${rowLabel(summary, row)} (contributes ${healthPart.toFixed(0)})`,
    `${(rowHealth.rate * 100).toFixed(1)}% of recent recorded readings flagged (contributes ${ratePart.toFixed(0)})`,
  ];

  const narrative = [
    `This report covers ${summary.name} from ${rowLabel(summary, rows[0])} to ${rowLabel(summary, row)} (${at + 1} of ${rows.length} readings).`,
    `At that point the documented health score is ${rowHealth.score ?? '—'}/100 (${rowHealth.status}); ${(rowHealth.rate * 100).toFixed(1)}% of the preceding readings were flagged by the detectors.`,
    bySensor.size
      ? `Most flagged recently: ${[...bySensor.entries()].slice(0, 3).map(([k, v]) => `${m.sensors.find((s) => s.key === k)?.label ?? k} (${v.count})`).join(', ')}.`
      : 'No readings were flagged in the recent part of the record up to this point.',
    m.priorAnalysis
      ? `The previous analysis reported ${m.priorAnalysis.recentAnomalyPercent}% recent anomalies (${m.priorAnalysis.method}); it uses a different method from this report’s detectors.`
      : '',
  ].filter(Boolean).join('\n\n');

  const report: MaintenanceReport = {
    ...header(m, user),
    title: `Maintenance report (recorded data): ${m.id} ${m.name}`,
    mode: 'rule_based',
    model: null,
    dataSource: {
      mode: 'HISTORICAL_REPLAY',
      description: `Recorded dataset "${summary.name}" (${summary.sourceFile}), replayed. Values are as recorded; nothing was changed.`,
      period: `${rowLabel(summary, rows[0])} to ${rowLabel(summary, row)}`,
      datasetId: summary.id,
    },
    health: { score: rowHealth.score, status: rowHealth.status, components: components.map(({ label, penalty, reason }) => ({ label, penalty, reason })) },
    kpis: kpisFor(m, row.values, true),
    anomalies: flagged.slice(0, 15).map(({ i, f }) => ({
      when: rowLabel(summary, rows[i]),
      sensor: m.sensors.find((s) => s.key === f.sensorKey)?.label ?? f.sensorKey,
      detector: DETECTOR_LABELS[f.detector] ?? f.detector,
      severity: f.severity,
      message: f.message,
    })),
    evidence,
    possibleCauses: causes.slice(0, 6),
    priority: { level, score, reasons },
    actions: actions.slice(0, 6),
    narrative,
    limitations: [
      'Report on recorded data, produced by the rule-based analysis (detectors and documented health score).',
      'Anomaly flags are statistical; none is a confirmed fault. Possible causes must be confirmed by inspection.',
      ...summary.notes,
    ],
  };
  saveReport(report);
  return report;
}
