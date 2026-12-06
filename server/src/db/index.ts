import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite storage (Node's built-in driver). All SQL lives in the repository modules,
 * so Phase 5 can move to PostgreSQL / Supabase by replacing them.
 */
const MIGRATIONS: string[] = [
  `CREATE TABLE datasets (
     id TEXT PRIMARY KEY,
     machine_id TEXT NOT NULL,
     name TEXT NOT NULL,
     origin TEXT NOT NULL CHECK (origin IN ('seed','import')),
     source_file TEXT NOT NULL,
     time_basis TEXT NOT NULL,
     interval_seconds REAL,
     row_count INTEGER NOT NULL,
     sensors_json TEXT NOT NULL,
     notes_json TEXT NOT NULL,
     created_at TEXT NOT NULL,
     created_by TEXT
   );
   CREATE TABLE dataset_rows (
     dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
     i INTEGER NOT NULL,
     t REAL NOT NULL,
     ref INTEGER,
     values_json TEXT NOT NULL,
     labels_json TEXT,
     PRIMARY KEY (dataset_id, i)
   );
   CREATE TABLE health_assessments (
     dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
     i INTEGER NOT NULL,
     score INTEGER,
     status TEXT NOT NULL,
     anomaly_rate REAL NOT NULL,
     PRIMARY KEY (dataset_id, i)
   );
   CREATE TABLE anomalies (
     dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
     i INTEGER NOT NULL,
     detector TEXT NOT NULL,
     sensor_key TEXT NOT NULL,
     severity TEXT NOT NULL,
     value REAL NOT NULL,
     reference REAL NOT NULL,
     message TEXT NOT NULL
   );
   CREATE INDEX anomalies_dataset ON anomalies(dataset_id, i);
   CREATE TABLE external_reports (
     id TEXT PRIMARY KEY,
     dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
     start_ref INTEGER NOT NULL,
     end_ref INTEGER NOT NULL,
     source TEXT NOT NULL,
     status TEXT NOT NULL,
     payload_json TEXT NOT NULL
   );
   CREATE TABLE analysis_meta (
     dataset_id TEXT PRIMARY KEY REFERENCES datasets(id) ON DELETE CASCADE,
     version INTEGER NOT NULL,
     basis TEXT NOT NULL,
     context_json TEXT NOT NULL
   );`,
  // 2: alerts, notes, maintenance tasks, AI reports (Phase 4)
  `CREATE TABLE alerts (
     id TEXT PRIMARY KEY,
     machine_id TEXT NOT NULL,
     sensor_key TEXT NOT NULL,
     category TEXT NOT NULL,
     severity TEXT NOT NULL CHECK (severity IN ('warning','critical')),
     title TEXT NOT NULL,
     message TEXT NOT NULL,
     source TEXT NOT NULL CHECK (source IN ('simulation','operator')),
     status TEXT NOT NULL CHECK (status IN ('open','acknowledged','resolved')),
     active INTEGER NOT NULL,
     created_at TEXT NOT NULL,
     last_seen_at TEXT NOT NULL,
     cleared_at TEXT,
     occurrences INTEGER NOT NULL,
     value REAL,
     peak_value REAL,
     unit TEXT NOT NULL,
     evidence TEXT NOT NULL,
     suggested_action TEXT NOT NULL,
     acknowledged_by TEXT,
     acknowledged_at TEXT,
     assigned_to TEXT,
     resolved_by TEXT,
     resolved_at TEXT,
     resolution TEXT,
     task_id TEXT,
     created_by TEXT
   );
   CREATE INDEX alerts_machine ON alerts(machine_id, status);
   CREATE INDEX alerts_created ON alerts(created_at);
   CREATE TABLE notes (
     id TEXT PRIMARY KEY,
     entity_type TEXT NOT NULL CHECK (entity_type IN ('alert','task')),
     entity_id TEXT NOT NULL,
     author_id TEXT NOT NULL,
     author_name TEXT NOT NULL,
     text TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX notes_entity ON notes(entity_type, entity_id);
   CREATE TABLE maintenance_tasks (
     id TEXT PRIMARY KEY,
     machine_id TEXT NOT NULL,
     title TEXT NOT NULL,
     description TEXT NOT NULL,
     type TEXT NOT NULL,
     priority TEXT NOT NULL CHECK (priority IN ('low','medium','high','urgent')),
     status TEXT NOT NULL CHECK (status IN ('open','in_progress','completed','cancelled')),
     assignee_id TEXT,
     alert_id TEXT,
     report_id TEXT,
     origin TEXT NOT NULL,
     due_date TEXT,
     created_by TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL,
     started_at TEXT,
     completed_at TEXT,
     completed_by TEXT,
     findings TEXT
   );
   CREATE INDEX tasks_machine ON maintenance_tasks(machine_id, status);
   CREATE TABLE ai_reports (
     id TEXT PRIMARY KEY,
     machine_id TEXT NOT NULL,
     title TEXT NOT NULL,
     created_at TEXT NOT NULL,
     created_by TEXT NOT NULL,
     mode TEXT NOT NULL,
     priority TEXT NOT NULL,
     source TEXT NOT NULL,
     report_json TEXT NOT NULL
   );
   CREATE INDEX reports_machine ON ai_reports(machine_id, created_at);`,
];

let db: DatabaseSync | null = null;

export function openDb(file = process.env.DB_FILE ?? path.resolve(process.cwd(), '.data', 'twin.db')): DatabaseSync {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set((db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map((r) => r.version));
  MIGRATIONS.forEach((sql, idx) => {
    const v = idx + 1;
    if (applied.has(v)) return;
    db!.exec('BEGIN');
    try {
      db!.exec(sql);
      db!.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(v, new Date().toISOString());
      db!.exec('COMMIT');
    } catch (e) {
      db!.exec('ROLLBACK');
      throw e;
    }
  });
  return db;
}

export function getDb(): DatabaseSync {
  if (!db) throw new Error('Database not opened');
  return db;
}

export function transaction<T>(fn: () => T): T {
  const d = getDb();
  d.exec('BEGIN');
  try {
    const out = fn();
    d.exec('COMMIT');
    return out;
  } catch (e) {
    d.exec('ROLLBACK');
    throw e;
  }
}
