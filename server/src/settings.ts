import type { SystemSettings } from '@dt/shared';
import { getDb } from './db';

/** System settings kept in the database; defaults come from the environment. */
const DEFAULTS = (): SystemSettings => ({
  autoFaults: process.env.SIM_FAULTS !== 'off',
  aiMode: process.env.AI_PROVIDER === 'rules' ? 'rules' : 'auto',
});

let cache: SystemSettings | null = null;
const listeners = new Set<(s: SystemSettings) => void>();

export function getSettings(): SystemSettings {
  if (cache) return cache;
  const out = DEFAULTS();
  try {
    const rows = getDb().prepare('SELECT key, value_json FROM settings').all() as Array<{ key: string; value_json: string }>;
    for (const r of rows) if (r.key in out) (out as unknown as Record<string, unknown>)[r.key] = JSON.parse(r.value_json);
  } catch {
    // Database not open (unit tests of other modules): environment defaults.
    return out;
  }
  cache = out;
  return out;
}

export function updateSettings(patch: Partial<SystemSettings>, userId: string): SystemSettings {
  const t = new Date().toISOString();
  const stmt = getDb().prepare(`INSERT INTO settings (key, value_json, updated_at, updated_by) VALUES (?, ?, ?, ?)
                                ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at, updated_by = excluded.updated_by`);
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) stmt.run(k, JSON.stringify(v), t, userId);
  cache = null;
  const s = getSettings();
  for (const l of listeners) l(s);
  return s;
}

export function onSettingsChange(l: (s: SystemSettings) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
