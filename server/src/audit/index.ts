import type { AuditEvent, PublicUser, Role, StaffActivity } from '@dt/shared';
import { getDb } from '../db';
import { listStaff } from '../auth/users';

/**
 * Append-only audit history: who did what, when. There is no update or delete path.
 */
export type Actor = Pick<PublicUser, 'id' | 'name' | 'role'> | 'system';

interface Row {
  id: number;
  at: string;
  actor_id: string | null;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  details_json: string | null;
}

const toEvent = (r: Row): AuditEvent => ({
  id: r.id, at: r.at, actorId: r.actor_id, actorName: r.actor_name, actorRole: r.actor_role as Role | 'system',
  action: r.action, entityType: r.entity_type, entityId: r.entity_id, summary: r.summary,
  details: r.details_json ? (JSON.parse(r.details_json) as Record<string, unknown>) : null,
});

export function audit(
  actor: Actor | undefined,
  action: string,
  entity: { type: string; id?: string | null },
  summary: string,
  details?: Record<string, unknown>,
): void {
  const a = !actor || actor === 'system' ? { id: null, name: 'System', role: 'system' } : actor;
  try {
    getDb().prepare(`INSERT INTO audit_events (at, actor_id, actor_name, actor_role, action, entity_type, entity_id, summary, details_json)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(new Date().toISOString(), a.id, a.name, a.role, action, entity.type, entity.id ?? null, summary, details ? JSON.stringify(details) : null);
  } catch (e) {
    // Auditing must not break the action it records; the failure is logged on the server.
    console.error('[audit] failed to record', action, e);
  }
}

export interface AuditQuery {
  actorId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  machineId?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  before?: number;
}

export function listAudit(f: AuditQuery = {}): AuditEvent[] {
  const where: string[] = [];
  const args: Array<string | number> = [];
  if (f.actorId) { where.push('actor_id = ?'); args.push(f.actorId); }
  if (f.action) { where.push('action LIKE ?'); args.push(`${f.action}%`); }
  if (f.entityType) { where.push('entity_type = ?'); args.push(f.entityType); }
  if (f.entityId) { where.push('entity_id = ?'); args.push(f.entityId); }
  if (f.machineId) { where.push("(entity_id = ? OR json_extract(details_json, '$.machineId') = ?)"); args.push(f.machineId, f.machineId); }
  if (f.from) { where.push('at >= ?'); args.push(f.from); }
  if (f.to) { where.push('at <= ?'); args.push(f.to); }
  if (f.q) { where.push('(summary LIKE ? OR actor_name LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`); }
  if (f.before) { where.push('id < ?'); args.push(f.before); }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  const sql = `SELECT * FROM audit_events ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${limit}`;
  return (getDb().prepare(sql).all(...args) as unknown as Row[]).map(toEvent);
}

/** Per-person activity for supervisors: last sign-in, last action and the latest few events. */
export function staffActivity(): StaffActivity[] {
  const db = getDb();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  return listStaff().map((u) => {
    const recent = (db.prepare('SELECT * FROM audit_events WHERE actor_id = ? ORDER BY id DESC LIMIT 5').all(u.id) as unknown as Row[]).map(toEvent);
    const count = db.prepare('SELECT COUNT(*) AS n FROM audit_events WHERE actor_id = ? AND at >= ?').get(u.id, since) as { n: number };
    return {
      userId: u.id, name: u.name, role: u.role, active: u.active, lastLoginAt: u.lastLoginAt,
      lastActionAt: recent[0]?.at ?? null, actions7d: count.n, recent,
    };
  });
}
