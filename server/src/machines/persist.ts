import type { OperatingState } from '@dt/shared';
import { getDb } from '../db';
import { getState, onStateChange, setOperatingState } from './stateStore';

/**
 * Keeps the simulated operating states (running, stopped, ...) in the database so an approved
 * Stop is still in effect after the server restarts. Only the state and its note are stored.
 */
export function restoreStates(): number {
  const rows = getDb().prepare('SELECT machine_id, state, note FROM machine_states').all() as Array<{ machine_id: string; state: OperatingState; note: string | null }>;
  let n = 0;
  for (const r of rows) {
    const cur = getState(r.machine_id);
    if (!cur) continue;
    if (cur.state !== r.state || cur.note !== (r.note ?? undefined)) setOperatingState(r.machine_id, r.state, r.note ?? undefined);
    n++;
  }
  return n;
}

export function persistStates(): () => void {
  const stmt = getDb().prepare(`INSERT INTO machine_states (machine_id, state, note, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(machine_id) DO UPDATE SET state = excluded.state, note = excluded.note, updated_at = excluded.updated_at
    WHERE machine_states.state IS NOT excluded.state OR machine_states.note IS NOT excluded.note`);
  return onStateChange((s) => {
    try {
      stmt.run(s.id, s.state, s.note ?? null, s.updatedAt);
    } catch (e) {
      console.error('[state] could not save machine state', e);
    }
  });
}
