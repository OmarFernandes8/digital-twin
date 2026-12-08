import type { MachineConfig, MachineRuntimeState, PublicUser, SiteArea } from '@dt/shared';
import { useAuth } from '../store/auth';

export class ApiError extends Error {
  constructor(public status: number, message: string, public details: string[] = []) {
    super(message);
  }
}

const BASE = import.meta.env.VITE_API_URL ?? '';

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useAuth.getState().token;
  const res = await fetch(`${BASE}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) useAuth.getState().signOut();
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`, Array.isArray(body.details) ? body.details : []);
  }
  return body as T;
}

export interface AuthConfig {
  staffLoginEnabled: boolean;
  demoLogins: { password: string; accounts: Array<{ email: string; role: Exclude<PublicUser['role'], 'visitor'>; name: string }> } | null;
}

export interface SiteResponse {
  name: string;
  areas: SiteArea[];
  machines: MachineConfig[];
  states: MachineRuntimeState[];
}

export const endpoints = {
  site: () => api<SiteResponse>('/site'),
  states: () => api<MachineRuntimeState[]>('/machines/states'),
  login: (email: string, password: string) =>
    api<{ token: string; user: PublicUser }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => api<{ user: PublicUser }>('/auth/me'),
  authConfig: () => api<AuthConfig>('/auth/config'),
  users: () => api<PublicUser[]>('/admin/users'),
};
