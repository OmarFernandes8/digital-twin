import bcrypt from 'bcryptjs';
import type { PublicUser, Role } from '@dt/shared';
import { config } from '../config';

/**
 * Phase 1 user store: seeded demonstration staff accounts held in memory.
 * Phase 5 replaces this with database-backed users (Supabase Auth or Postgres).
 */
interface StoredUser extends PublicUser {
  passwordHash: string;
}

const SEED: Array<{ id: string; name: string; email: string; role: Role }> = [
  { id: 'u-operator', name: 'Demo Operator', email: 'operator@demo.local', role: 'operator' },
  { id: 'u-engineer', name: 'Demo Maintenance Engineer', email: 'engineer@demo.local', role: 'engineer' },
  { id: 'u-supervisor', name: 'Demo Supervisor', email: 'supervisor@demo.local', role: 'supervisor' },
  { id: 'u-admin', name: 'Demo Administrator', email: 'admin@demo.local', role: 'admin' },
];

let users: StoredUser[] = [];

export function seedUsers(password = config.demoPassword): void {
  if (!password) {
    users = [];
    return;
  }
  const hash = bcrypt.hashSync(password, 10);
  users = SEED.map((u) => ({ ...u, passwordHash: hash }));
}

export function staffLoginEnabled(): boolean {
  return users.length > 0;
}

export function toPublic(u: StoredUser): PublicUser {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

export async function verifyCredentials(email: string, password: string): Promise<PublicUser | null> {
  const user = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  if (!user) return null;
  return (await bcrypt.compare(password, user.passwordHash)) ? toPublic(user) : null;
}

export function findUser(id: string): PublicUser | null {
  const u = users.find((x) => x.id === id);
  return u ? toPublic(u) : null;
}

export function listUsers(): PublicUser[] {
  return users.map(toPublic);
}
