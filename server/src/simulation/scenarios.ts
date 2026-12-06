/**
 * Simulated fault scenarios.
 *
 * The demonstration site runs on simulated data, and a healthy simulation never
 * crosses a limit, so alerts, priorities and the assistant would have nothing to
 * show. These scenarios move a few sensors of one machine at a time toward an
 * abnormal value and back, one after another. They are labelled everywhere as
 * simulated faults; nothing here describes a real machine.
 *
 * Each effect moves the sensor's target value from nominal toward `target`:
 *   developing  0 → 1 over rampSec
 *   present     1 for holdSec
 *   recovering  1 → 0 over recoverSec
 * then a gap with no fault before the next scenario.
 */

export interface FaultScenario {
  id: string;
  machineId: string;
  title: string;
  effects: Array<{ sensorKey: string; target: number }>;
}

export const FAULT_SCENARIOS: FaultScenario[] = [
  {
    id: 'gearbox-bearing-wear',
    machineId: 'GB-001',
    title: 'Simulated bearing wear in the gearbox',
    effects: [
      { sensorKey: 'rms', target: 5.3 },
      { sensorKey: 'kurtosis', target: 5.1 },
      { sensorKey: 'oil_temperature', target: 74 },
    ],
  },
  {
    id: 'pump-cavitation',
    machineId: 'PM-001',
    title: 'Simulated cavitation at the pump inlet',
    effects: [
      { sensorKey: 'flow_rate', target: 96 },
      { sensorKey: 'pressure', target: 4.7 },
      { sensorKey: 'vibration', target: 5.0 },
    ],
  },
  {
    id: 'compressor-cooling',
    machineId: 'CP-001',
    title: 'Simulated loss of compressor cooling',
    effects: [
      { sensorKey: 'temperature', target: 104 },
      { sensorKey: 'airflow', target: 11.2 },
    ],
  },
  {
    id: 'motor-lubrication',
    machineId: 'MT-001',
    title: 'Simulated motor bearing lubrication fault',
    effects: [
      { sensorKey: 'vibration', target: 7.6 },
      { sensorKey: 'temperature', target: 93 },
      { sensorKey: 'current', target: 138 },
    ],
  },
];

export interface ScenarioTiming {
  rampSec: number;
  holdSec: number;
  recoverSec: number;
  gapSec: number;
}

export const DEFAULT_TIMING: ScenarioTiming = { rampSec: 240, holdSec: 240, recoverSec: 180, gapSec: 180 };

export interface ActiveScenario {
  scenario: FaultScenario;
  /** 0–1: how far the effects have moved toward their targets. */
  factor: number;
  phase: 'developing' | 'present' | 'recovering';
}

export class ScenarioSchedule {
  constructor(
    readonly scenarios: FaultScenario[],
    /** Epoch ms when the first scenario starts. */
    readonly startAt: number,
    readonly timing: ScenarioTiming = DEFAULT_TIMING,
  ) {}

  get cycleMs(): number {
    const t = this.timing;
    return (t.rampSec + t.holdSec + t.recoverSec + t.gapSec) * 1000;
  }

  /** The scenario affecting the site at a given time, if any. */
  at(ms: number): ActiveScenario | null {
    if (!this.scenarios.length || ms < this.startAt) return null;
    const k = Math.floor((ms - this.startAt) / this.cycleMs);
    const s = (ms - this.startAt - k * this.cycleMs) / 1000;
    const { rampSec, holdSec, recoverSec } = this.timing;
    const scenario = this.scenarios[k % this.scenarios.length];
    if (s < rampSec) return { scenario, factor: s / rampSec, phase: 'developing' };
    if (s < rampSec + holdSec) return { scenario, factor: 1, phase: 'present' };
    if (s < rampSec + holdSec + recoverSec) return { scenario, factor: 1 - (s - rampSec - holdSec) / recoverSec, phase: 'recovering' };
    return null;
  }
}
