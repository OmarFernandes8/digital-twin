import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { MACHINES, type PublicUser, type Role, type StaffUser } from '@dt/shared';
import { config } from '../config';
import { getDb } from '../db';

/**
 * Staff accounts, stored in the database with bcrypt password hashes.
 * Demonstration accounts are created when DEMO_STAFF_PASSWORD is set (always in development);
 * a first administrator can be created with ADMIN_EMAIL and ADMIN_PASSWORD.
 */
type StaffRole = Exclude<Role, 'visitor'>;

interface Row {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  password_hash: string;
  active: number;
  machine_access_json: string | null;
  token_version: number;
  demo: number;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

export const DEMO_ACCOUNTS: Array<{ id: string; name: string; email: string; role: StaffRole; machineAccess: string[] | null }> = [
  // The demo operator may control a subset of machines, to show machine-level permissions.
  { id: 'u-operator', name: 'Demo Operator', email: 'operator@demo.local', role: 'operator', machineAccess: ['MT-001', 'CV-001', 'PM-001', 'CP-001', 'GB-001'] },
  { id: 'u-engineer', name: 'Demo Maintenance Engineer', email: 'engineer@demo.local', role: 'engineer', machineAccess: null },
  { id: 'u-supervisor', name: 'Demo Supervisor', email: 'supervisor@demo.local', role: 'supervisor', machineAccess: null },
  { id: 'u-admin', name: 'Demo Administrator', email: 'admin@demo.local', role: 'admin', machineAccess: null },
];

export const PASSWORD_MIN = 8;
const BCRYPT_ROUNDS = 10;
const now = () => new Date().toISOString();

const parseAccess = (j: string | null): string[] | null => (j ? (JSON.parse(j) as string[]) : null);

export function toStaff(r: Row): StaffUser {
  return {
    id: r.id, name: r.name, email: r.email, role: r.role, active: !!r.active,
    machineAccess: parseAccess(r.machine_access_json), createdAt: r.created_at, updatedAt: r.updated_at, lastLoginAt: r.last_login_at,
  };
}

function toPublicRow(r: Row): PublicUser {
  return { id: r.id, name: r.name, email: r.email, role: r.role, machineAccess: parseAccess(r.machine_access_json) };
}

const row = (id: string) => getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
const rowByEmail = (email: string) => getDb().prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email.trim()) as Row | undefined;

/**
 * Creates the demonstration accounts if they are missing and sets their password, and the
 * bootstrap administrator from ADMIN_EMAIL / ADMIN_PASSWORD. With no demo password, existing demo
 * accounts are deactivated so a production deployment never keeps a known password.
 */
export function seedUsers(password = config.demoPassword): void {
  const db = getDb();
  if (password) {
    const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    for (const u of DEMO_ACCOUNTS) {
      const existing = row(u.id);
      if (existing) {
        db.prepare('UPDATE users SET password_hash = ?, active = 1 WHERE id = ?').run(hash, u.id);
      } else {
        const t = now();
        db.prepare(`INSERT INTO users (id, name, email, role, password_hash, active, machine_access_json, demo, created_at, updated_at, created_by)
                    VALUES (?, ?, ?, ?, ?, 1, ?, 1, ?, ?, 'system')`)
          .run(u.id, u.name, u.email, u.role, hash, u.machineAccess ? JSON.stringify(u.machineAccess) : null, t, t);
      }
    }
  } else {
    db.prepare('UPDATE users SET active = 0, token_version = token_version + 1 WHERE demo = 1 AND active = 1').run();
  }
  const adminEmail = process.env.ADMIN_EMAIL?.trim();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword && !rowByEmail(adminEmail)) {
    if (adminPassword.length < PASSWORD_MIN) throw new Error(`ADMIN_PASSWORD must be at least ${PASSWORD_MIN} characters.`);
    createUser({ name: 'Administrator', email: adminEmail, role: 'admin', password: adminPassword, machineAccess: null }, 'system');
  }
}

/**
 * On a public demo the shared demo accounts are listed on the sign-in page, so a visitor could otherwise
 * change their password or role and lock everyone else out. While PUBLIC_DEMO_LOGINS is on they are read-only.
 */
export function isLockedDemoAccount(id: string): boolean {
  return config.publicDemoLogins && DEMO_ACCOUNTS.some((a) => a.id === id);
}
export const DEMO_LOCKED = 'Shared demo accounts cannot be changed on the public demo. Create a new staff account to try this.';
const isDemoEmail = (email: string) => DEMO_ACCOUNTS.some((a) => a.email === email);

export function staffLoginEnabled(): boolean {
  return (getDb().prepare('SELECT COUNT(*) AS n FROM users WHERE active = 1').get() as { n: number }).n > 0;
}

/* ------------------------------------------------------------ sign-in lockout */

const FAIL_LIMIT = 5;
const FAIL_WINDOW_MS = 15 * 60_000;
const failures = new Map<string, number[]>();

export function loginLocked(email: string): boolean {
  const key = email.trim().toLowerCase();
  const recent = (failures.get(key) ?? []).filter((t) => Date.now() - t < FAIL_WINDOW_MS);
  failures.set(key, recent);
  return recent.length >= FAIL_LIMIT;
}

export type LoginResult = { ok: true; user: PublicUser; tokenVersion: number } | { ok: false; reason: 'invalid' | 'locked' | 'inactive' };

export async function verifyCredentials(email: string, password: string): Promise<LoginResult> {
  const key = email.trim().toLowerCase();
  if (loginLocked(key)) return { ok: false, reason: 'locked' };
  const r = rowByEmail(key);
  // Compare against a dummy hash for unknown emails so response time does not reveal which exist.
  const ok = await bcrypt.compare(password, r?.password_hash ?? '$2b$10$a8sj1dG8Eu7pqQJMWNBcW.cC6BmUXrgzI0sXKRAD.FZbUZvJBt2A6');
  if (!r || !ok) {
    // A shared demo account's password is public, so locking it would only let one visitor block the others.
    if (!(config.publicDemoLogins && isDemoEmail(key))) failures.set(key, [...(failures.get(key) ?? []), Date.now()]);
    return { ok: false, reason: 'invalid' };
  }
  if (!r.active) return { ok: false, reason: 'inactive' };
  failures.delete(key);
  getDb().prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), r.id);
  return { ok: true, user: toPublicRow(r), tokenVersion: r.token_version };
}

/** The signed-in user for a token, or null if the account is gone, inactive or the token was revoked. */
export function userForToken(id: string, tokenVersion: number | undefined): PublicUser | null {
  const r = row(id);
  if (!r || !r.active || (tokenVersion ?? 0) !== r.token_version) return null;
  return toPublicRow(r);
}

export function findUser(id: string): PublicUser | null {
  const r = row(id);
  return r ? toPublicRow(r) : null;
}

export function getStaffUser(id: string): StaffUser | null {
  const r = row(id);
  return r ? toStaff(r) : null;
}

export function listUsers(): PublicUser[] {
  return (getDb().prepare('SELECT * FROM users WHERE active = 1 ORDER BY name').all() as unknown as Row[]).map(toPublicRow);
}

export function listStaff(): StaffUser[] {
  return (getDb().prepare('SELECT * FROM users ORDER BY active DESC, name').all() as unknown as Row[]).map(toStaff);
}

/** Whether a user may request controls for a machine. */
export function hasMachineAccess(user: PublicUser, machineId: string): boolean {
  return !user.machineAccess || user.machineAccess.includes(machineId);
}

/* --------------------------------------------------------------- management */

export class UserError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function validAccess(access: string[] | null): string[] | null {
  if (access === null) return null;
  const ids = new Set(MACHINES.map((m) => m.id));
  const bad = access.filter((a) => !ids.has(a));
  if (bad.length) throw new UserError(`Unknown machines: ${bad.join(', ')}`);
  return [...new Set(access)].sort();
}

export function createUser(
  input: { name: string; email: string; role: StaffRole; password: string; machineAccess: string[] | null },
  createdBy: string,
): StaffUser {
  if (rowByEmail(input.email)) throw new UserError('An account with this email already exists', 409);
  if (input.password.length < PASSWORD_MIN) throw new UserError(`Passwords need at least ${PASSWORD_MIN} characters`);
  const id = `u-${randomUUID().slice(0, 8)}`;
  const t = now();
  getDb().prepare(`INSERT INTO users (id, name, email, role, password_hash, active, machine_access_json, created_at, updated_at, created_by)
                   VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`)
    .run(id, input.name.trim(), input.email.trim(), input.role, bcrypt.hashSync(input.password, BCRYPT_ROUNDS),
      input.role === 'operator' && input.machineAccess ? JSON.stringify(validAccess(input.machineAccess)) : null, t, t, createdBy);
  return toStaff(row(id)!);
}

const activeAdmins = () =>
  (getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get() as { n: number }).n;

export function updateUser(
  id: string,
  patch: { name?: string; role?: StaffRole; active?: boolean; machineAccess?: string[] | null },
  actorId: string,
): { before: StaffUser; after: StaffUser } {
  const r = row(id);
  if (!r) throw new UserError('User not found', 404);
  const before = toStaff(r);
  const role = patch.role ?? r.role;
  const active = patch.active ?? !!r.active;
  if (id === actorId && (role !== r.role || !active)) throw new UserError('You cannot change your own role or deactivate your own account');
  if (r.role === 'admin' && r.active && (role !== 'admin' || !active) && activeAdmins() <= 1) {
    throw new UserError('At least one active administrator must remain');
  }
  // Machine restrictions apply to operators; other roles cover every machine.
  let access = patch.machineAccess !== undefined ? validAccess(patch.machineAccess) : parseAccess(r.machine_access_json);
  if (role !== 'operator') access = null;
  // Changing role or deactivating signs the user out everywhere.
  const revoke = role !== r.role || active !== !!r.active ? 1 : 0;
  getDb().prepare(`UPDATE users SET name = ?, role = ?, active = ?, machine_access_json = ?, token_version = token_version + ?, updated_at = ? WHERE id = ?`)
    .run((patch.name ?? r.name).trim(), role, active ? 1 : 0, access ? JSON.stringify(access) : null, revoke, now(), id);
  return { before, after: toStaff(row(id)!) };
}

/** Sets a new password and signs the user out of existing sessions. */
export function setPassword(id: string, password: string): void {
  if (password.length < PASSWORD_MIN) throw new UserError(`Passwords need at least ${PASSWORD_MIN} characters`);
  if (!row(id)) throw new UserError('User not found', 404);
  getDb().prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?')
    .run(bcrypt.hashSync(password, BCRYPT_ROUNDS), now(), id);
}

export async function checkPassword(id: string, password: string): Promise<boolean> {
  const r = row(id);
  return !!r && bcrypt.compare(password, r.password_hash);
}

export function tokenVersion(id: string): number {
  return row(id)?.token_version ?? 0;
}
