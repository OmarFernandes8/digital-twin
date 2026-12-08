import type { DatasetRow, DatasetSummary, ExternalReport, MachineConfig, OperatingState, SensorDefinition, SensorKind } from './types';
import { evaluateSensor } from './thresholds';

/**
 * Anomaly detection and health scoring.
 *
 * These are documented, rule-based and statistical checks. They flag readings that
 * look unusual; they do not confirm a mechanical fault and they are not validated
 * failure predictions.
 *
 * Detectors
 *  threshold           value beyond a configured warning / critical limit
 *  baseline_deviation  value more than 4σ (warning) or 6σ (critical) from the baseline mean,
 *                      on the side that indicates a problem for that kind of sensor
 *  rpm_relative        vibration higher than expected for the current speed: residual of
 *                      a straight-line fit RMS = a·RPM + b, flagged above 3.5σ / 5σ
 *  sustained_trend     the mean of the last 30 values is at least 1.5σ above the baseline
 *                      (or above the speed-adjusted expectation) and at least 15% higher
 *  external_model      a flag supplied with the data by an external model (e.g. Isolation Forest)
 *
 * Baseline
 *  live simulation   mean = nominal value, σ = (normal max − normal min) / 6
 *  historical data   mean and σ of the first 25% of the dataset, assumed to be early,
 *                    healthy operation. This assumption is stated wherever results appear.
 */

export type DetectorId = 'threshold' | 'baseline_deviation' | 'rpm_relative' | 'sustained_trend' | 'external_model';
export type FindingSeverity = 'warning' | 'critical';

export const DETECTOR_LABELS: Record<DetectorId, string> = {
  threshold: 'Configured threshold',
  baseline_deviation: 'Deviation from baseline',
  rpm_relative: 'Vibration relative to speed',
  sustained_trend: 'Sustained trend',
  external_model: 'External model flag',
};

export interface AnomalyFinding {
  detector: DetectorId;
  sensorKey: string;
  severity: FindingSeverity;
  value: number;
  /** The limit, expected value or baseline the value was compared with. */
  reference: number;
  message: string;
}

export interface SensorBaseline {
  mean: number;
  sd: number;
}

/** Linear relation used by the rpm_relative detector. */
export interface RelationFit {
  sensorKey: string;
  from: string;
  a: number;
  b: number;
  sd: number;
}

export interface AnalysisContext {
  baselines: Record<string, SensorBaseline>;
  relations: RelationFit[];
  basis: string;
}

export type HealthStatus = 'normal' | 'warning' | 'critical' | 'unavailable';

export interface HealthComponent {
  key: string;
  label: string;
  penalty: number;
  reason: string;
}

export interface HealthAssessment {
  machineId: string;
  score: number | null;
  status: HealthStatus;
  /** Share of recent readings with at least one finding (0–1). */
  anomalyRate: number;
  components: HealthComponent[];
}

const Z_WARN = 4;
const Z_CRIT = 6;
const REL_WARN = 3.5;
const REL_CRIT = 5;
export const TREND_WINDOW = 30;
const TREND_SIGMA = 1.5;
const TREND_MIN_CHANGE = 0.15;
export const BASELINE_FRACTION = 0.25;

/** Which side of the baseline indicates a problem for each kind of sensor. */
const DEVIATION_SIDE: Partial<Record<SensorKind, 'high' | 'low'>> = {
  vibration: 'high',
  statistic: 'high',
  temperature: 'high',
  current: 'high',
  load: 'high',
  flow: 'low',
  pressure: 'low',
};

/** Relative importance of each kind of sensor in the health score. */
export const HEALTH_WEIGHTS: Record<SensorKind, number> = {
  vibration: 1,
  statistic: 0.9,
  temperature: 0.9,
  pressure: 0.7,
  flow: 0.7,
  current: 0.6,
  voltage: 0.5,
  frequency: 0.5,
  load: 0.5,
  speed: 0.4,
  power: 0.3,
  environment: 0,
};

const fmt = (v: number, d = 2) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(d));
const unit = (s: SensorDefinition) => (s.unit ? ` ${s.unit}` : '');

function relationSources(machine: MachineConfig): Array<{ sensor: SensorDefinition; from: SensorDefinition }> {
  const out: Array<{ sensor: SensorDefinition; from: SensorDefinition }> = [];
  for (const s of machine.sensors) {
    const from = s.dependsOn && machine.sensors.find((x) => x.key === s.dependsOn!.from);
    // Only relations driven by a measured speed are condition indicators (not e.g. power from wind).
    if (from && from.kind === 'speed' && s.kind === 'vibration') out.push({ sensor: s, from });
  }
  return out;
}

/** Baseline for live simulation, from the catalogue. */
export function catalogContext(machine: MachineConfig): AnalysisContext {
  const baselines: Record<string, SensorBaseline> = {};
  for (const s of machine.sensors) baselines[s.key] = { mean: s.nominal, sd: Math.max((s.normalMax - s.normalMin) / 6, 1e-9) };
  const relations = relationSources(machine).map(({ sensor, from }) => ({
    sensorKey: sensor.key,
    from: from.key,
    a: sensor.dependsOn!.a,
    b: sensor.dependsOn!.b,
    sd: sensor.dependsOn!.noiseSd,
  }));
  return { baselines, relations, basis: 'Configured nominal values and normal ranges' };
}

/** Baseline for a historical dataset: first 25% of its rows. */
export function datasetContext(machine: MachineConfig, rows: Array<{ values: Record<string, number | null> }>): AnalysisContext {
  const n = Math.max(10, Math.floor(rows.length * BASELINE_FRACTION));
  const base = rows.slice(0, n);
  const baselines: Record<string, SensorBaseline> = {};
  for (const s of machine.sensors) {
    const vals = base.map((r) => r.values[s.key]).filter((v): v is number => typeof v === 'number');
    if (vals.length < 5) continue;
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
    baselines[s.key] = { mean, sd: Math.max(sd, Math.abs(mean) * 1e-3, 1e-9) };
  }
  const relations: RelationFit[] = [];
  for (const { sensor, from } of relationSources(machine)) {
    const pts = base
      .map((r) => [r.values[from.key], r.values[sensor.key]] as const)
      .filter((p): p is readonly [number, number] => typeof p[0] === 'number' && typeof p[1] === 'number');
    if (pts.length < 10) continue;
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let sxy = 0;
    let sxx = 0;
    for (const [x, y] of pts) {
      sxy += (x - mx) * (y - my);
      sxx += (x - mx) ** 2;
    }
    const a = sxx ? sxy / sxx : 0;
    const b = my - a * mx;
    const res = pts.map(([x, y]) => y - (a * x + b));
    const sd = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / Math.max(1, res.length - 2));
    relations.push({ sensorKey: sensor.key, from: from.key, a, b, sd: Math.max(sd, 1e-9) });
  }
  return { baselines, relations, basis: `First ${Math.round(BASELINE_FRACTION * 100)}% of the dataset (${n} rows), assumed early, healthy operation` };
}

/**
 * Sequential analyser: feed readings in time order. Keeps the short history the
 * sustained-trend detector needs.
 */
export class ReadingAnalyzer {
  private recent: Record<string, number[]> = {};
  constructor(
    private readonly machine: MachineConfig,
    private readonly ctx: AnalysisContext,
  ) {}

  analyze(values: Record<string, number | null>, state: OperatingState, externalFlag?: number | null): AnomalyFinding[] {
    const out: AnomalyFinding[] = [];
    if (state === 'offline') return out;
    const running = state === 'running';
    const relationKeys = new Set(this.ctx.relations.map((r) => r.sensorKey));

    for (const s of this.machine.sensors) {
      const v = values[s.key];
      if (typeof v !== 'number') continue;

      // 1. Configured thresholds
      const level = evaluateSensor(s, v, state);
      if (level === 'warning' || level === 'critical') {
        const t = s.thresholds!;
        const high = level === 'critical' ? t.critHigh : t.warnHigh;
        const low = level === 'critical' ? t.critLow : t.warnLow;
        const isHigh = high !== undefined && v > high;
        const limit = (isHigh ? high : low) ?? 0;
        out.push({
          detector: 'threshold', sensorKey: s.key, severity: level, value: v, reference: limit,
          message: `${s.label} ${fmt(v)}${unit(s)} is ${isHigh ? 'above' : 'below'} the ${level} limit of ${fmt(limit)}${unit(s)}.`,
        });
      }

      // 2. Deviation from baseline (not for sensors judged relative to speed)
      const side = DEVIATION_SIDE[s.kind];
      const base = this.ctx.baselines[s.key];
      if (side && base && !relationKeys.has(s.key) && (side === 'high' || running)) {
        const z = (v - base.mean) / base.sd;
        const zs = side === 'high' ? z : -z;
        if (zs >= Z_WARN) {
          out.push({
            detector: 'baseline_deviation', sensorKey: s.key, severity: zs >= Z_CRIT ? 'critical' : 'warning', value: v, reference: base.mean,
            message: `${s.label} ${fmt(v)}${unit(s)} is ${zs.toFixed(1)}σ ${side === 'high' ? 'above' : 'below'} the baseline mean of ${fmt(base.mean)}${unit(s)}.`,
          });
        }
      }

      // 4. Sustained upward trend in vibration-type indicators
      if ((s.kind === 'vibration' || s.kind === 'statistic') && running) {
        const rel = this.ctx.relations.find((r) => r.sensorKey === s.key);
        let signal: number | null = v;
        let mean = base?.mean ?? 0;
        let sd = base?.sd ?? 0;
        if (rel) {
          const x = values[rel.from];
          signal = typeof x === 'number' ? v - (rel.a * x + rel.b) : null;
          mean = 0;
          sd = rel.sd;
        }
        if (signal !== null && sd > 0) {
          const buf = (this.recent[s.key] ??= []);
          buf.push(signal);
          if (buf.length > TREND_WINDOW) buf.shift();
          if (buf.length === TREND_WINDOW) {
            const m = buf.reduce((a, b) => a + b, 0) / buf.length;
            // A 30-value mean has a standard error of σ/√30 ≈ 0.18σ, so a 1.5σ shift is far beyond noise.
            const shift = (m - mean) / sd;
            // Also require a practically meaningful change: 15% of the baseline level
            // (for speed-adjusted vibration: 15% of the expected value at the current speed).
            const x = rel ? values[rel.from] : null;
            const level = rel && typeof x === 'number' ? Math.abs(rel.a * x + rel.b) : Math.abs(mean);
            if (shift >= TREND_SIGMA && m - mean >= TREND_MIN_CHANGE * level) {
              out.push({
                detector: 'sustained_trend', sensorKey: s.key, severity: 'warning', value: v, reference: mean,
                message: rel
                  ? `${s.label} has averaged ${shift.toFixed(1)}σ above the speed-adjusted expectation over the last ${TREND_WINDOW} readings.`
                  : `${s.label} has averaged ${fmt(m)}${unit(s)} over the last ${TREND_WINDOW} readings, ${shift.toFixed(1)}σ above the baseline.`,
              });
            }
          }
        }
      }
    }

    // 3. Vibration relative to speed
    if (running) {
      for (const rel of this.ctx.relations) {
        const v = values[rel.sensorKey];
        const x = values[rel.from];
        if (typeof v !== 'number' || typeof x !== 'number') continue;
        const expected = rel.a * x + rel.b;
        const z = (v - expected) / rel.sd;
        if (z >= REL_WARN) {
          const s = this.machine.sensors.find((k) => k.key === rel.sensorKey)!;
          const src = this.machine.sensors.find((k) => k.key === rel.from)!;
          out.push({
            detector: 'rpm_relative', sensorKey: rel.sensorKey, severity: z >= REL_CRIT ? 'critical' : 'warning', value: v, reference: expected,
            message: `${s.label} ${fmt(v, 3)} is higher than the ${fmt(expected, 3)} expected at ${fmt(x, 0)}${unit(src)} (+${z.toFixed(1)}σ).`,
          });
        }
      }
    }

    // 5. External model flag
    if (typeof externalFlag === 'number' && externalFlag !== 0) {
      out.push({
        detector: 'external_model', sensorKey: '*', severity: 'warning', value: externalFlag, reference: 0,
        message: 'Flagged as anomalous by the external model supplied with this dataset.',
      });
    }
    return out;
  }
}

function excursion(s: SensorDefinition, v: number, running: boolean): number {
  const t = s.thresholds;
  const band = Math.max(s.normalMax - s.normalMin, 1e-9);
  if (v > s.normalMax) {
    const warn = t?.warnHigh;
    const crit = t?.critHigh;
    if (warn === undefined || warn <= s.normalMax) return (v - s.normalMax) / band;
    if (v <= warn) return (v - s.normalMax) / (warn - s.normalMax);
    if (crit === undefined || crit <= warn) return 1 + (v - warn) / (warn - s.normalMax);
    return 1 + (v - warn) / (crit - warn);
  }
  if (v < s.normalMin && running) {
    const warn = t?.warnLow;
    const crit = t?.critLow;
    if (warn === undefined || warn >= s.normalMin) return t?.direction === 'high' ? 0 : (s.normalMin - v) / band;
    if (v >= warn) return (s.normalMin - v) / (s.normalMin - warn);
    if (crit === undefined || crit >= warn) return 1 + (warn - v) / (s.normalMin - warn);
    return 1 + (warn - v) / (warn - crit);
  }
  return 0;
}

/** 0 inside the normal band, 15 at the warning limit, 35 at the critical limit, at most 40. */
export function penaltyFor(e: number): number {
  if (e <= 0) return 0;
  if (e <= 1) return 15 * e;
  if (e <= 2) return 15 + 20 * (e - 1);
  return 40;
}

/**
 * Health score (0–100) for one reading.
 *
 *  1. Every sensor gets an excursion e: 0 inside its normal band, 1 at its warning limit,
 *     2 at its critical limit (low limits only while running). Sensors judged relative to
 *     speed use their residual instead: e = (residual/σ − 2) / 2, so e = 1 at 4σ.
 *  2. Sensor penalty = weight(kind) × penaltyFor(e), where penaltyFor rises 0 → 15 → 35 → 40.
 *  3. Condition penalty = the largest sensor penalty + 25% of the others (capped at 60).
 *  4. Anomaly penalty = 0.8 × recent anomaly rate in % (capped at 30).
 *  5. Score = 100 − condition penalty − anomaly penalty.
 *
 * Status: ≥ 80 normal (green), 60–79 warning (yellow), < 60 critical (red),
 * offline or no data: unavailable (grey).
 */
export function computeHealth(
  machine: MachineConfig,
  values: Record<string, number | null> | undefined,
  state: OperatingState,
  anomalyRate: number,
  ctx: AnalysisContext,
): HealthAssessment {
  const hasData = !!values && Object.values(values).some((v) => typeof v === 'number');
  // A stopped or paused machine is not scored: its readings (zero speed, cooling) say nothing about wear.
  if (state !== 'running' || !hasData) {
    return { machineId: machine.id, score: null, status: 'unavailable', anomalyRate, components: [] };
  }
  const running = state === 'running';
  const components: HealthComponent[] = [];
  for (const s of machine.sensors) {
    const v = values![s.key];
    const w = HEALTH_WEIGHTS[s.kind];
    if (typeof v !== 'number' || w === 0) continue;
    const rel = ctx.relations.find((r) => r.sensorKey === s.key);
    let e: number;
    let reason: string;
    if (rel) {
      const x = values![rel.from];
      if (typeof x !== 'number' || !running) continue;
      const z = (v - (rel.a * x + rel.b)) / rel.sd;
      e = Math.max(0, (z - 2) / 2);
      reason = `${z >= 0 ? '+' : ''}${z.toFixed(1)}σ relative to speed`;
    } else {
      e = excursion(s, v, running);
      reason = e > 0 ? `${fmt(v)}${unit(s)} outside normal ${fmt(s.normalMin)}–${fmt(s.normalMax)}${unit(s)}` : 'within normal range';
    }
    const p = w * penaltyFor(e);
    if (p > 0) components.push({ key: s.key, label: s.label, penalty: Math.round(p * 10) / 10, reason });
  }
  components.sort((a, b) => b.penalty - a.penalty);
  const [top, ...rest] = components;
  const condition = Math.min(60, (top?.penalty ?? 0) + 0.25 * rest.reduce((a, c) => a + c.penalty, 0));
  const anomaly = Math.min(30, 0.8 * anomalyRate * 100);
  if (anomaly > 0) {
    components.push({ key: '*anomaly', label: 'Recent anomaly rate', penalty: Math.round(anomaly * 10) / 10, reason: `${(anomalyRate * 100).toFixed(1)}% of recent readings flagged` });
  }
  const score = Math.max(0, Math.min(100, Math.round(100 - condition - anomaly)));
  return { machineId: machine.id, score, status: healthStatus(score), anomalyRate, components };
}

export function healthStatus(score: number | null): HealthStatus {
  if (score === null) return 'unavailable';
  if (score >= 80) return 'normal';
  if (score >= 60) return 'warning';
  return 'critical';
}

/* ---------- Dataset analysis results, as served by GET /api/datasets/:id ---------- */

export interface RowAnalysis {
  score: number | null;
  status: HealthStatus;
  rate: number;
}

export interface DatasetPayload {
  summary: DatasetSummary;
  rows: DatasetRow[];
  health: RowAnalysis[];
  /** Findings for rows that have any, keyed by row index. */
  findings: Record<number, AnomalyFinding[]>;
  stats: {
    flaggedRows: number;
    overallRate: number;
    recentRate: number;
    recentFrom: number;
    byDetector: Record<string, number>;
    bySensor: Record<string, number>;
    basis: string;
    relations: AnalysisContext['relations'];
    /** Baselines and relations used, so a client can show the health breakdown of any row. */
    context: AnalysisContext | null;
  };
  reports: ExternalReport[];
}


/* ---------- CSV import ---------- */

export interface PreviewColumn {
  name: string;
  numeric: number;
  missing: number;
  min: number | null;
  max: number | null;
  sample: string[];
}

export interface CsvPreview {
  delimiter: string;
  rowCount: number;
  header: string[];
  sample: string[][];
  columns: PreviewColumn[];
}

export interface ImportReport {
  datasetId: string;
  rowsRead: number;
  rowsImported: number;
  dropped: { invalidTime: number; missingValues: number; duplicateTime: number };
  nonNumericCells: number;
  filledByInterpolation: number;
  leftEmpty: number;
  conversions: string[];
  warnings: string[];
}

