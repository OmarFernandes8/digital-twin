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

/**
 * `target` moves an independent sensor's mean toward a value. `scale` multiplies a sensor that is
 * computed from another one (for example turbine vibration RMS from speed) by up to that factor.
 */
export type ScenarioEffect = { sensorKey: string; target: number; scale?: never } | { sensorKey: string; scale: number; target?: never };

export interface FaultScenario {
  id: string;
  machineId: string;
  title: string;
  description?: string;
  effects: ScenarioEffect[];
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

/**
 * Further demonstration conditions that staff can start from the scenario selector.
 * They are not part of the automatic cycle.
 */
export const DEMO_SCENARIOS: FaultScenario[] = [
  {
    id: 'motor-overheating',
    machineId: 'MT-001',
    title: 'Simulated rising motor winding temperature',
    description: 'Winding temperature climbs past the warning limit, with a small rise in phase current.',
    effects: [
      { sensorKey: 'temperature', target: 126 },
      { sensorKey: 'current', target: 140 },
    ],
  },
  {
    id: 'turbine-vibration',
    machineId: 'WT-001',
    title: 'Simulated elevated turbine vibration',
    description: 'Vibration RMS rises to about 2.5 times its speed-dependent level and kurtosis becomes impulsive.',
    effects: [
      { sensorKey: 'vibration_rms', scale: 2.5 },
      { sensorKey: 'kurtosis', target: 5.4 },
      { sensorKey: 'crest_factor', target: 5.9 },
    ],
  },
  {
    id: 'pump-pressure-drop',
    machineId: 'PM-001',
    title: 'Simulated falling pump discharge pressure',
    description: 'Discharge pressure falls below the warning limit while flow drops.',
    effects: [
      { sensorKey: 'pressure', target: 3.9 },
      { sensorKey: 'flow_rate', target: 101 },
    ],
  },
  {
    id: 'compressor-vibration',
    machineId: 'CP-001',
    title: 'Simulated increasing compressor vibration',
    description: 'Vibration velocity rises into the warning zone with a slight temperature increase.',
    effects: [
      { sensorKey: 'vibration', target: 6.3 },
      { sensorKey: 'temperature', target: 90 },
    ],
  },
  {
    id: 'conveyor-overcurrent',
    machineId: 'CV-001',
    title: 'Simulated excessive conveyor motor current',
    description: 'Drive motor current climbs past the warning limit as the belt load increases.',
    effects: [
      { sensorKey: 'motor_current', target: 24.5 },
      { sensorKey: 'load', target: 53 },
    ],
  },
];

for (const [id, d] of Object.entries({
  'gearbox-bearing-wear': 'Gearbox vibration RMS, kurtosis and oil temperature rise together.',
  'pump-cavitation': 'Flow and discharge pressure fall while vibration rises.',
  'compressor-cooling': 'Discharge temperature rises and airflow falls.',
  'motor-lubrication': 'Motor vibration, winding temperature and current rise together.',
})) {
  const s = FAULT_SCENARIOS.find((x) => x.id === id);
  if (s) s.description = d;
}

/** Every scenario the selector offers. */
export const ALL_SCENARIOS: FaultScenario[] = [...FAULT_SCENARIOS, ...DEMO_SCENARIOS];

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
  /** Started from the scenario selector rather than the automatic cycle. */
  manual?: boolean;
}

/** Anything the simulator can ask which scenario is active. */
export interface ScenarioSource {
  readonly scenarios: FaultScenario[];
  at(ms: number): ActiveScenario | null;
}

export class ScenarioSchedule implements ScenarioSource {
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

/** Manual runs develop over 90 s, hold for 10 minutes and recover over 90 s unless stopped earlier. */
export const MANUAL_TIMING: ScenarioTiming = { rampSec: 90, holdSec: 600, recoverSec: 90, gapSec: 0 };

interface ManualRun {
  scenario: FaultScenario;
  startAt: number;
  startedBy: string;
  timing: ScenarioTiming;
  /** Set when stopped early: recovery runs from the factor reached at that moment. */
  stop?: { at: number; from: number };
}

/**
 * Combines the automatic fault cycle with runs started from the scenario selector.
 * A manual run takes precedence while it lasts; the automatic cycle can be switched off.
 */
export class ScenarioDirector implements ScenarioSource {
  readonly scenarios = ALL_SCENARIOS;
  private manual: ManualRun | null = null;

  constructor(
    private readonly auto: ScenarioSchedule | null,
    public autoEnabled = true,
  ) {}

  private manualAt(ms: number): ActiveScenario | null {
    const m = this.manual;
    if (!m) return null;
    if (m.stop) {
      const f = m.stop.from * (1 - (ms - m.stop.at) / (m.timing.recoverSec * 1000));
      if (f <= 0) { this.manual = null; return null; }
      return { scenario: m.scenario, factor: f, phase: 'recovering', manual: true };
    }
    const a = new ScenarioSchedule([m.scenario], m.startAt, m.timing).at(ms);
    const total = (m.timing.rampSec + m.timing.holdSec + m.timing.recoverSec) * 1000;
    if (!a || ms - m.startAt >= total) { this.manual = ms >= m.startAt ? null : this.manual; return null; }
    return { ...a, manual: true };
  }

  at(ms: number): ActiveScenario | null {
    if (this.manual) {
      const a = this.manualAt(ms);
      if (a) return a;
      // A manual run that has not started yet (backdated warm-up) blocks nothing.
    }
    return this.autoEnabled && this.auto ? this.auto.at(ms) : null;
  }

  /** Starts a scenario now, replacing any manual run in progress. */
  run(id: string, startedBy: string, now = Date.now(), timing = MANUAL_TIMING): FaultScenario {
    const scenario = this.scenarios.find((s) => s.id === id);
    if (!scenario) throw new Error(`Unknown scenario ${id}`);
    this.manual = { scenario, startAt: now, startedBy, timing };
    return scenario;
  }

  /** Begins recovery of the manual run, if one is active. Returns false if there was none. */
  stop(now = Date.now()): boolean {
    const a = this.manualAt(now);
    if (!a || !this.manual) return false;
    if (a.phase !== 'recovering') this.manual.stop = { at: now, from: a.factor };
    return true;
  }

  manualInfo(now = Date.now()): { scenario: FaultScenario; startedBy: string; phase: ActiveScenario['phase'] } | null {
    const a = this.manualAt(now);
    return a && this.manual ? { scenario: this.manual.scenario, startedBy: this.manual.startedBy, phase: a.phase } : null;
  }
}
