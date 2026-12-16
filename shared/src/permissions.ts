import type { Role } from './types';

/**
 * Permission matrix. The server enforces these on every API route;
 * the client only uses them to decide what to show.
 */
export const PERMISSIONS = {
  'site:view': ['visitor', 'operator', 'engineer', 'supervisor', 'admin'],
  'machine:view-detail': ['operator', 'engineer', 'supervisor', 'admin'],
  'machine:diagnostics': ['engineer', 'supervisor', 'admin'],
  'ai:use': ['engineer', 'supervisor', 'admin'],
  'control:request': ['operator', 'supervisor', 'admin'],
  'control:approve': ['supervisor', 'admin'],
  'maintenance:manage': ['engineer', 'supervisor', 'admin'],
  'alerts:view': ['operator', 'engineer', 'supervisor', 'admin'],
  'alerts:acknowledge': ['engineer', 'supervisor', 'admin'],
  'problems:report': ['operator', 'engineer', 'supervisor', 'admin'],
  'staff:view-activity': ['supervisor', 'admin'],
  'users:manage': ['admin'],
  'audit:view': ['supervisor', 'admin'],
  'data:import': ['engineer', 'admin'],
  'scenarios:run': ['engineer', 'supervisor', 'admin'],
  'settings:manage': ['admin'],
  'limits:manage': ['admin'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  const r: Role = role ?? 'visitor';
  return (PERMISSIONS[permission] as readonly Role[]).includes(r);
}

export const ROLE_LABELS: Record<Role, string> = {
  visitor: 'Public Visitor',
  operator: 'Operator',
  engineer: 'Maintenance Engineer',
  supervisor: 'Supervisor',
  admin: 'Administrator',
};
