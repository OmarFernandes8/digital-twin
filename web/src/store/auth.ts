import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PublicUser, Role } from '@dt/shared';

interface AuthState {
  token: string | null;
  user: PublicUser | null;
  setSession: (token: string, user: PublicUser) => void;
  signOut: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setSession: (token, user) => set({ token, user }),
      signOut: () => set({ token: null, user: null }),
    }),
    { name: 'dt-auth' },
  ),
);

export const useRole = (): Role => useAuth((s) => s.user?.role ?? 'visitor');
