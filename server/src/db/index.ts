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
