import { MACHINES } from './catalog';
import type { MachineConfig, SensorThresholds } from './types';

/**
 * Expert warning limits.
 *
 * The catalogue holds demonstration limits. An administrator can replace them for any sensor with limits
 * from their own professional knowledge (manufacturer data, site experience). The server stores the change
 * and applies it to the catalogue in memory, so the live threshold checks, health scores, alerts, charts
 * and the assistant all use the new limits at once. Every change carries a reason and is recorded.
 */
export interface LimitOverride {
  machineId: string;
  sensorKey: string;
  thresholds: SensorThresholds;
  reason: string;
  updatedBy: string | null;
  updatedAt: string;
}

/** Catalogue limits as shipped, kept so an override can be undone. */
const DEFAULTS = new Map<string, SensorThresholds | undefined>();
for (const m of MACHINES) for (const s of m.sensors) DEFAULTS.set(`${m.id}/${s.key}`, s.thresholds ? { ...s.thresholds } : undefined);

export function defaultLimits(machineId: string, sensorKey: string): SensorThresholds | undefined {
  const t = DEFAULTS.get(`${machineId}/${sensorKey}`);
  return t ? { ...t } : undefined;
}

/** Replaces every sensor's limits with its default, then applies the given overrides. */
export function applyLimitOverrides(overrides: LimitOverride[]): void {
  const byKey = new Map(overrides.map((o) => [`${o.machineId}/${o.sensorKey}`, o.thresholds]));
  for (const m of MACHINES) {
    for (const s of m.sensors) {
      const k = `${m.id}/${s.key}`;
      const t = byKey.get(k) ?? DEFAULTS.get(k);
      s.thresholds = t ? { ...t } : undefined;
    }
  }
}

/** Keeps only the limits that the direction uses. */
export function normalizeLimits(t: SensorThresholds): SensorThresholds {
  const out: SensorThresholds = { direction: t.direction };
  if (t.direction !== 'low') {
    if (t.warnHigh !== undefined) out.warnHigh = t.warnHigh;
    if (t.critHigh !== undefined) out.critHigh = t.critHigh;
  }
  if (t.direction !== 'high') {
    if (t.warnLow !== undefined) out.warnLow = t.warnLow;
    if (t.critLow !== undefined) out.critLow = t.critLow;
  }
  return out;
}

/** Returns a reason the limits cannot be used, or null when they are consistent. */
export function validateLimits(raw: SensorThresholds): string | null {
  const t = normalizeLimits(raw);
  const vals = [t.warnHigh, t.critHigh, t.warnLow, t.critLow].filter((v) => v !== undefined);
  if (vals.some((v) => !Number.isFinite(v))) return 'Every limit must be a number.';
  if (t.direction !== 'low' && t.warnHigh === undefined) return 'A high warning limit is required.';
  if (t.direction !== 'high' && t.warnLow === undefined) return 'A low warning limit is required.';
  if (t.warnHigh !== undefined && t.critHigh !== undefined && t.critHigh <= t.warnHigh) return 'The high critical limit must be above the high warning limit.';
  if (t.warnLow !== undefined && t.critLow !== undefined && t.critLow >= t.warnLow) return 'The low critical limit must be below the low warning limit.';
  if (t.warnLow !== undefined && t.warnHigh !== undefined && t.warnLow >= t.warnHigh) return 'The low warning limit must be below the high warning limit.';
  return null;
}

/** Copies of the given machines with the effective limits (override, else default). For clients that hold copies. */
export function withLimits(machines: MachineConfig[], overrides: LimitOverride[]): MachineConfig[] {
  const byKey = new Map(overrides.map((o) => [`${o.machineId}/${o.sensorKey}`, o.thresholds]));
  return machines.map((m) => ({
    ...m,
    sensors: m.sensors.map((s) => {
      const k = `${m.id}/${s.key}`;
      const t = byKey.get(k) ?? DEFAULTS.get(k);
      return { ...s, thresholds: t ? { ...t } : undefined };
    }),
  }));
}
