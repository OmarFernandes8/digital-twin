import { create } from 'zustand';
import { withLimits, type MachineConfig, type MachineRuntimeState, type SiteArea } from '@dt/shared';
import { endpoints } from '../lib/api';
import { connectLive } from './live';
import { useLimits } from './limits';
import { NO_FILTERS, type SiteFilters } from '../lib/health';

export type Connection = 'connecting' | 'online' | 'offline';

interface SiteState {
  name: string;
  areas: SiteArea[];
  machines: MachineConfig[];
  states: Record<string, MachineRuntimeState>;
  connection: Connection;
  lastSync: string | null;
  error: string | null;

  selectedId: string | null;
  hoveredId: string | null;
  showLabels: boolean;
  /** Colour machines by health score instead of operating state. */
  heatmap: boolean;
  filters: SiteFilters;
  /** Bumped to ask the 3D camera to return to the full site view. */
  overviewRequest: number;
  areaRequest: { id: string; n: number } | null;

  load: () => Promise<void>;
  refreshStates: () => Promise<void>;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  toggleLabels: () => void;
  toggleHeatmap: () => void;
  setFilters: (f: Partial<SiteFilters>) => void;
  clearFilters: () => void;
  showOverview: () => void;
  focusArea: (id: string) => void;
}

const indexStates = (list: MachineRuntimeState[]) => Object.fromEntries(list.map((s) => [s.id, s]));

export const useSite = create<SiteState>((set, get) => ({
  name: '',
  areas: [],
  machines: [],
  states: {},
  connection: 'connecting',
  lastSync: null,
  error: null,
  selectedId: null,
  hoveredId: null,
  showLabels: true,
  heatmap: false,
  filters: NO_FILTERS,
  overviewRequest: 0,
  areaRequest: null,

  load: async () => {
    try {
      const site = await endpoints.site();
      set({
        name: site.name,
        areas: site.areas,
        machines: withLimits(site.machines, useLimits.getState().overrides),
        states: indexStates(site.states),
        connection: 'online',
        lastSync: new Date().toISOString(),
        error: null,
      });
    } catch (e) {
      set({ connection: 'offline', error: (e as Error).message });
    }
  },

  refreshStates: async () => {
    if (!get().machines.length) return get().load();
    try {
      const list = await endpoints.states();
      set({ states: indexStates(list), connection: 'online', lastSync: new Date().toISOString(), error: null });
    } catch (e) {
      set({ connection: 'offline', error: (e as Error).message });
    }
  },

  select: (id) => set({ selectedId: id }),
  hover: (id) => set({ hoveredId: id }),
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleHeatmap: () => set((s) => ({ heatmap: !s.heatmap })),
  setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
  clearFilters: () => set({ filters: NO_FILTERS }),
  showOverview: () => set((s) => ({ selectedId: null, overviewRequest: s.overviewRequest + 1 })),
  focusArea: (id) => set((s) => ({ selectedId: null, areaRequest: { id, n: (s.areaRequest?.n ?? 0) + 1 } })),
}));

/** Loads the site configuration once, then keeps states current through the realtime stream. */
export function startSiteSync(): () => void {
  void useSite.getState().load();
  void useLimits.getState().load();
  return connectLive();
}
