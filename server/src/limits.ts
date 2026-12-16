import { applyLimitOverrides, getMachine, normalizeLimits, type LimitOverride, type PublicUser, type SensorThresholds } from '@dt/shared';
import { getDb } from './db';

/** Expert warning limits: stored in the database, applied to the in-memory catalogue. */

const listeners = new Set<() => void>();

interface Row { machine_id: string; sensor_key: string; thresholds_json: string; reason: string; updated_by_name: string | null; updated_at: string }

export function listLimitOverrides(): LimitOverride[] {
  const rows = getDb().prepare('SELECT * FROM limit_overrides ORDER BY machine_id, sensor_key').all() as unknown as Row[];
  return rows
    .filter((r) => getMachine(r.machine_id)?.sensors.some((s) => s.key === r.sensor_key))
    .map((r) => ({
      machineId: r.machine_id, sensorKey: r.sensor_key, thresholds: JSON.parse(r.thresholds_json) as SensorThresholds,
      reason: r.reason, updatedBy: r.updated_by_name, updatedAt: r.updated_at,
    }));
}

/** Applies the stored limits to the catalogue. Called at start-up and after every change. */
export function loadLimitOverrides(): void {
  applyLimitOverrides(listLimitOverrides());
}

export function setLimitOverride(user: PublicUser, machineId: string, sensorKey: string, thresholds: SensorThresholds, reason: string): LimitOverride {
  const t = new Date().toISOString();
  getDb().prepare(`INSERT INTO limit_overrides (machine_id, sensor_key, thresholds_json, reason, updated_by, updated_by_name, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(machine_id, sensor_key) DO UPDATE SET thresholds_json = excluded.thresholds_json, reason = excluded.reason,
                     updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, updated_at = excluded.updated_at`)
    .run(machineId, sensorKey, JSON.stringify(normalizeLimits(thresholds)), reason, user.id, user.name, t);
  changed();
  return listLimitOverrides().find((o) => o.machineId === machineId && o.sensorKey === sensorKey)!;
}

export function clearLimitOverride(machineId: string, sensorKey: string): boolean {
  const r = getDb().prepare('DELETE FROM limit_overrides WHERE machine_id = ? AND sensor_key = ?').run(machineId, sensorKey);
  if (r.changes) changed();
  return r.changes > 0;
}

function changed() {
  loadLimitOverrides();
  for (const l of listeners) l();
}

export function onLimitsChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
