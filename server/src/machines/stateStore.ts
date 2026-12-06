import type { MachineRuntimeState, OperatingState } from '@dt/shared';
import { MACHINES } from '@dt/shared';

/**
 * The single authoritative runtime state for every machine. The 3D site,
 * dashboards and (later) the simulation engine, alerts and controls all read
 * and write through this store so they can never disagree.
 */
type Listener = (state: MachineRuntimeState) => void;

const states = new Map<string, MachineRuntimeState>();
const listeners = new Set<Listener>();

/** Initial demonstration states. HP-001 starts stopped to show the offline styling. */
const INITIAL: Record<string, { state: OperatingState; note?: string }> = {
  'HP-001': { state: 'stopped', note: 'Simulated: stopped for scheduled filter change' },
};

export function resetStates(): void {
  states.clear();
  const now = new Date().toISOString();
  for (const m of MACHINES) {
    const init = INITIAL[m.id] ?? { state: 'running' as OperatingState };
    states.set(m.id, {
      id: m.id,
      state: init.state,
      rpm: init.state === 'running' ? m.nominalRpm : 0,
      // Datasets are not imported yet (Phase 3), so every machine runs on simulation.
      dataMode: 'SIMULATION',
      updatedAt: now,
      note: init.note,
    });
  }
}

export function getStates(): MachineRuntimeState[] {
  return [...states.values()];
}

export function getState(id: string): MachineRuntimeState | undefined {
  return states.get(id);
}

export function setOperatingState(id: string, state: OperatingState, note?: string): MachineRuntimeState {
  const current = states.get(id);
  const machine = MACHINES.find((m) => m.id === id);
  if (!current || !machine) throw new Error(`Unknown machine ${id}`);
  const next: MachineRuntimeState = {
    ...current,
    state,
    rpm: state === 'running' ? machine.nominalRpm : 0,
    updatedAt: new Date().toISOString(),
    note,
  };
  states.set(id, next);
  for (const l of listeners) l(next);
  return next;
}

/** Updates the animated speed from the simulation without emitting a state-change event. */
export function setRpm(id: string, rpm: number): void {
  const current = states.get(id);
  if (current) current.rpm = Math.round(rpm * 10) / 10;
}

export function onStateChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

resetStates();

/** Marks (or clears) a simulated fault scenario on a machine. Emits a state change. */
export function setScenario(id: string, scenario: MachineRuntimeState['scenario']): void {
  const current = states.get(id);
  if (!current) return;
  const next: MachineRuntimeState = { ...current, scenario, updatedAt: new Date().toISOString() };
  if (!scenario) delete next.scenario;
  states.set(id, next);
  for (const l of listeners) l(next);
}
