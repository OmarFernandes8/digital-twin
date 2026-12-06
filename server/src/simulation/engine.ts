import {
  AMBIENT_TEMPERATURE,
  MACHINES,
  type MachineConfig,
  type MachineReading,
  type SensorDefinition,
  type SensorKind,
  type StoppedBehaviour,
} from '@dt/shared';
import { getState, setRpm, setScenario } from '../machines/stateStore';
import { FAULT_SCENARIOS, ScenarioDirector, ScenarioSchedule, type ActiveScenario, type ScenarioSource } from './scenarios';
import { createRandom, type Random } from './random';

/**
 * Simulation engine.
 *
 * Every sensor is modelled as an Ornstein–Uhlenbeck process: it drifts randomly
 * but is pulled back toward its nominal value, so readings look like real
 * process noise and stay inside the configured normal band while a machine runs.
 * Sensors with `dependsOn` are computed from another sensor instead
 * (value = a·source^exponent + b + smoothed noise), e.g. turbine RMS from RPM.
 *
 * When a machine is not running, each sensor follows its stopped behaviour:
 *  zero     decays to 0 within a few seconds (speeds, flows, pressures, currents…)
 *  ambient  cools slowly toward ambient temperature
 *  hold     keeps reading normally (e.g. supply voltage at a motor's terminals)
 *  none     has no meaningful value (kurtosis, crest factor): reported as null
 *  continue unaffected by the machine (e.g. wind speed)
 */

const DEFAULT_STOPPED: Record<SensorKind, StoppedBehaviour> = {
  speed: 'zero',
  vibration: 'zero',
  statistic: 'none',
  temperature: 'ambient',
  flow: 'zero',
  pressure: 'zero',
  current: 'zero',
  voltage: 'zero',
  power: 'zero',
  frequency: 'zero',
  load: 'zero',
  environment: 'continue',
};

/** Mean-reversion rates (1/s). Temperatures react slowly; wind changes over tens of seconds. */
const THETA: Partial<Record<SensorKind, number>> = { temperature: 0.03, environment: 0.05 };
const DEFAULT_THETA = 0.25;
const COAST_DOWN = 0.7;
const COOL_DOWN = 0.03;

export interface SimulatorOptions {
  tickMs?: number;
  historySize?: number;
  seed?: number;
  machines?: MachineConfig[];
  /** Simulated fault scenarios; none by default. */
  scenarios?: ScenarioSource | null;
}

type Listener = (readings: MachineReading[]) => void;

export function stoppedBehaviour(s: SensorDefinition): StoppedBehaviour {
  return s.whenStopped ?? DEFAULT_STOPPED[s.kind];
}

/** Sensors ordered so every dependency is computed before the sensors that use it. */
function orderSensors(sensors: SensorDefinition[]): SensorDefinition[] {
  const done = new Set<string>();
  const out: SensorDefinition[] = [];
  let pending = [...sensors];
  for (let pass = 0; pending.length && pass < sensors.length + 1; pass++) {
    pending = pending.filter((s) => {
      if (!s.dependsOn || done.has(s.dependsOn.from)) {
        out.push(s);
        done.add(s.key);
        return false;
      }
      return true;
    });
  }
  if (pending.length) throw new Error(`Circular or missing sensor dependency: ${pending.map((s) => s.key).join(', ')}`);
  return out;
}

function round(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

export class Simulator {
  readonly tickMs: number;
  private readonly historySize: number;
  private readonly rnd: Random;
  private readonly machines: MachineConfig[];
  private readonly order = new Map<string, SensorDefinition[]>();
  /** Internal continuous value of every sensor, kept even while reported as null. */
  private readonly x = new Map<string, Record<string, number>>();
  /** Smoothed noise term of dependent sensors. */
  private readonly noise = new Map<string, Record<string, number>>();
  private readonly history = new Map<string, MachineReading[]>();
  private readonly listeners = new Set<Listener>();
  private seq = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  readonly scenarios: ScenarioSource | null;
  private activeScenarioKey: string | null = null;

  constructor(opts: SimulatorOptions = {}) {
    this.tickMs = opts.tickMs ?? 2000;
    this.historySize = opts.historySize ?? 450;
    this.rnd = createRandom(opts.seed);
    this.machines = opts.machines ?? MACHINES;
    this.scenarios = opts.scenarios ?? null;
    for (const m of this.machines) {
      this.order.set(m.id, orderSensors(m.sensors));
      const running = getState(m.id)?.state === 'running';
      const init: Record<string, number> = {};
      for (const s of m.sensors) {
        const b = stoppedBehaviour(s);
        init[s.key] = running || b === 'hold' || b === 'continue' ? s.nominal : b === 'ambient' ? AMBIENT_TEMPERATURE : b === 'zero' ? 0 : s.nominal;
      }
      this.x.set(m.id, init);
      this.noise.set(m.id, {});
      this.history.set(m.id, []);
    }
  }

  /** Advance every machine by dt seconds and record one reading each. */
  step(dtSec = this.tickMs / 1000, at = new Date()): MachineReading[] {
    const active = this.scenarios?.at(at.getTime()) ?? null;
    this.publishScenario(active);
    const readings = this.machines.map((m) => this.stepMachine(m, dtSec, at, active));
    for (const l of this.listeners) l(readings);
    return readings;
  }

  private ou(x: number, mu: number, theta: number, sd: number, dt: number): number {
    const decay = Math.exp(-theta * dt);
    return mu + (x - mu) * decay + sd * Math.sqrt(1 - decay * decay) * this.rnd.normal();
  }

  /** Exposes the running scenario on the machine's runtime state so every view can label it. */
  private publishScenario(active: ActiveScenario | null): void {
    const key = active ? `${active.scenario.id}:${active.phase}` : null;
    if (key === this.activeScenarioKey) return;
    const prevId = this.activeScenarioKey?.split(':')[0];
    const prev = this.scenarios?.scenarios.find((x) => x.id === prevId);
    if (prev && prev.id !== active?.scenario.id) setScenario(prev.machineId, undefined);
    if (active) setScenario(active.scenario.machineId, { id: active.scenario.id, title: active.scenario.title, phase: active.phase });
    this.activeScenarioKey = key;
  }

  private stepMachine(m: MachineConfig, dt: number, at: Date, active: ActiveScenario | null = null): MachineReading {
    const faults = active && active.scenario.machineId === m.id ? active : null;
    const state = getState(m.id);
    const running = state?.state === 'running';
    const offline = state?.state === 'offline';
    const x = this.x.get(m.id)!;
    const noise = this.noise.get(m.id)!;
    const values: Record<string, number | null> = {};

    for (const s of this.order.get(m.id)!) {
      const behaviour = running ? 'running' : stoppedBehaviour(s);
      const sd = (s.normalMax - s.normalMin) / 6;
      const theta = THETA[s.kind] ?? DEFAULT_THETA;
      const prev = x[s.key];
      let next: number;

      if (behaviour === 'running' || behaviour === 'hold' || behaviour === 'continue') {
        if (s.dependsOn) {
          const d = s.dependsOn;
          const src = x[d.from] ?? 0;
          const n = (noise[s.key] ?? 0) * Math.exp(-0.12 * dt) + d.noiseSd * Math.sqrt(1 - Math.exp(-0.24 * dt)) * this.rnd.normal();
          noise[s.key] = n;
          let target = d.a * Math.pow(Math.max(src, 0), d.exponent ?? 1) + d.b + n;
          if (d.min !== undefined) target = Math.max(d.min, target);
          if (d.max !== undefined) target = Math.min(d.max, target);
          const scaled = faults?.scenario.effects.find((e) => e.sensorKey === s.key && e.scale !== undefined);
          if (scaled?.scale !== undefined) target *= 1 + (scaled.scale - 1) * faults!.factor;
          // Ease toward the target so a machine restarting from rest spins up smoothly.
          next = prev + (target - prev) * (1 - Math.exp(-1.5 * dt));
        } else {
          const effect = faults?.scenario.effects.find((e) => e.sensorKey === s.key && e.target !== undefined);
          const mu = effect ? s.nominal + (effect.target! - s.nominal) * faults!.factor : s.nominal;
          next = this.ou(prev, mu, theta, sd, dt);
          // Keep a settled value inside its normal band; values still converging (warming up, or under a
          // simulated fault) are not clamped.
          if (!effect && prev >= s.normalMin && prev <= s.normalMax) next = Math.min(s.normalMax, Math.max(s.normalMin, next));
        }
      } else if (behaviour === 'zero') {
        next = prev * Math.exp(-COAST_DOWN * dt);
        if (Math.abs(next) < Math.abs(s.nominal) * 0.01) next = 0;
      } else if (behaviour === 'ambient') {
        next = AMBIENT_TEMPERATURE + (prev - AMBIENT_TEMPERATURE) * Math.exp(-COOL_DOWN * dt);
      } else {
        next = prev; // 'none': keep the internal value, report null below
      }

      x[s.key] = next;
      values[s.key] = offline || (!running && behaviour === 'none') ? null : round(next, s.decimals);
    }

    setRpm(m.id, this.animationRpm(m, values, running));
    const reading: MachineReading = {
      machineId: m.id,
      ts: at.toISOString(),
      seq: ++this.seq,
      mode: state?.dataMode ?? 'SIMULATION',
      state: state?.state ?? 'offline',
      values,
    };
    const h = this.history.get(m.id)!;
    h.push(reading);
    if (h.length > this.historySize) h.splice(0, h.length - this.historySize);
    return reading;
  }

  /** Speed of the animated part, from the machine's animation sensor when it has one. */
  private animationRpm(m: MachineConfig, values: Record<string, number | null>, running: boolean): number {
    if (!m.animationSensor) return running ? m.nominalRpm : 0;
    const s = m.sensors.find((x) => x.key === m.animationSensor);
    const v = values[m.animationSensor];
    if (!s || typeof v !== 'number') return 0;
    return s.unit === 'rpm' ? v : (m.nominalRpm * v) / s.nominal;
  }

  /** Pre-fill history with backdated readings so charts are populated on first load. */
  warmUp(ticks: number, end = new Date()): void {
    for (let i = ticks; i > 0; i--) this.step(this.tickMs / 1000, new Date(end.getTime() - i * this.tickMs));
  }

  latest(id: string): MachineReading | undefined {
    const h = this.history.get(id);
    return h?.[h.length - 1];
  }

  allLatest(): MachineReading[] {
    return this.machines.map((m) => this.latest(m.id)).filter((r): r is MachineReading => !!r);
  }

  recent(id: string, limit = this.historySize): MachineReading[] {
    return (this.history.get(id) ?? []).slice(-limit);
  }

  onTick(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.step(), this.tickMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/**
 * The site's simulator. The automatic fault cycle starts SIM_FAULT_START_SEC (default 60) seconds
 * after the server starts and can be switched off with SIM_FAULTS=off or the administrator's
 * setting; staff can also start a scenario from the selector.
 */
export const scenarioDirector = new ScenarioDirector(
  new ScenarioSchedule(FAULT_SCENARIOS, Date.now() + Number(process.env.SIM_FAULT_START_SEC ?? 60) * 1000),
  process.env.SIM_FAULTS !== 'off',
);

export const simulator = new Simulator({
  tickMs: Number(process.env.SIM_TICK_MS ?? 2000),
  scenarios: scenarioDirector,
});
