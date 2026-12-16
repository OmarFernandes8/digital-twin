import { create } from 'zustand';
import { applyLimitOverrides, withLimits, type LimitOverride } from '@dt/shared';
import { api } from '../lib/api';
import { useSite } from './site';

/**
 * Expert warning limits set by an administrator. They are applied to the shared catalogue, so every
 * threshold chip, chart limit line and replay check in the browser uses the same limits as the server.
 */
interface LimitsState {
  overrides: LimitOverride[];
  /** Bumped after each change so components that read the catalogue re-render. */
  version: number;
  load: () => Promise<void>;
}

export const useLimits = create<LimitsState>((set) => ({
  overrides: [],
  version: 0,
  load: async () => {
    try {
      const overrides = await api<LimitOverride[]>('/limits');
      applyLimitOverrides(overrides);
      const machines = useSite.getState().machines;
      if (machines.length) useSite.setState({ machines: withLimits(machines, overrides) });
      set((s) => ({ overrides, version: s.version + 1 }));
    } catch {
      // Keep the limits already in use.
    }
  },
}));

export function overrideFor(list: LimitOverride[], machineId: string, sensorKey: string): LimitOverride | undefined {
  return list.find((o) => o.machineId === machineId && o.sensorKey === sensorKey);
}
