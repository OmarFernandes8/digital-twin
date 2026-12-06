import type { MachineConfig, MachineReading, OperatingState, SensorDefinition, SensorLevel } from './types';

/**
 * Compares one value with the sensor's configured thresholds.
 * Critical limits are checked before warning limits.
 *
 * Low limits (e.g. "pressure below 4.5 bar") describe a running machine, so they
 * apply only while it runs: a stopped pump at 0 bar is expected, not an alarm.
 * High limits always apply (a hot motor is a concern even when stopped).
 */
export function evaluateSensor(
  sensor: SensorDefinition,
  value: number | null | undefined,
  state: OperatingState = 'running',
): SensorLevel {
  if (value === null || value === undefined || Number.isNaN(value)) return 'unknown';
  const t = sensor.thresholds;
  if (!t) return 'normal';
  const low = state === 'running';
  if ((t.critHigh !== undefined && value > t.critHigh) || (low && t.critLow !== undefined && value < t.critLow)) return 'critical';
  if ((t.warnHigh !== undefined && value > t.warnHigh) || (low && t.warnLow !== undefined && value < t.warnLow)) return 'warning';
  return 'normal';
}

const RANK: Record<SensorLevel, number> = { unknown: 0, normal: 1, warning: 2, critical: 3 };

export interface ThresholdSummary {
  level: SensorLevel;
  /** Sensors outside their thresholds, worst first. */
  breaches: Array<{ key: string; label: string; level: SensorLevel; value: number }>;
}

/**
 * Worst threshold level across a machine's sensors. This is a threshold check only;
 * the documented health score arrives in Phase 3.
 */
export function summarizeThresholds(machine: MachineConfig, reading: MachineReading | undefined): ThresholdSummary {
  if (!reading) return { level: 'unknown', breaches: [] };
  let level: SensorLevel = 'unknown';
  const breaches: ThresholdSummary['breaches'] = [];
  for (const s of machine.sensors) {
    const v = reading.values[s.key];
    const l = evaluateSensor(s, v, reading.state);
    if (RANK[l] > RANK[level]) level = l;
    if ((l === 'warning' || l === 'critical') && typeof v === 'number') breaches.push({ key: s.key, label: s.label, level: l, value: v });
  }
  breaches.sort((a, b) => RANK[b.level] - RANK[a.level]);
  return { level, breaches };
}
