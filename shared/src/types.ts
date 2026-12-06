/**
 * Core domain types shared by the server and the web client.
 */

/** Where a reading comes from. Never present SIMULATION or HISTORICAL_REPLAY as LIVE. */
export type DataMode = 'LIVE' | 'HISTORICAL_REPLAY' | 'SIMULATION';

export type OperatingState = 'running' | 'paused' | 'stopped' | 'offline';

export type MachineType =
  | 'wind_turbine'
  | 'electric_motor'
  | 'centrifugal_pump'
  | 'air_compressor'
  | 'generator'
  | 'conveyor'
  | 'cooling_fan'
  | 'hydraulic_pump'
  | 'gearbox'
  | 'cnc'
  | 'water_pump'
  | 'bearing_rig';

/** Which side of the normal range is a problem. */
export type ThresholdDirection = 'high' | 'low' | 'both';

export interface SensorThresholds {
  direction: ThresholdDirection;
  /** Values beyond these trigger a warning. */
  warnHigh?: number;
  warnLow?: number;
  /** Values beyond these are critical. */
  critHigh?: number;
  critLow?: number;
}

/** Physical nature of a measurement. Drives simulation and stopped-machine behaviour. */
export type SensorKind =
  | 'speed'
  | 'vibration'
  | 'statistic'
  | 'temperature'
  | 'flow'
  | 'pressure'
  | 'current'
  | 'voltage'
  | 'power'
  | 'frequency'
  | 'load'
  | 'environment';

/** What a sensor reads while its machine is not running. */
export type StoppedBehaviour = 'zero' | 'hold' | 'ambient' | 'none' | 'continue';

/**
 * Simulated value derived from another sensor: value = a * source^exponent + b + noise.
 * Used, for example, to make turbine vibration RMS follow RPM as fitted from the dataset.
 */
export interface SensorDependency {
  from: string;
  a: number;
  b: number;
  exponent?: number;
  noiseSd: number;
  min?: number;
  max?: number;
  /** Where the coefficients come from. */
  basis: string;
}

export interface SensorDefinition {
  key: string;
  kind: SensorKind;
  label: string;
  unit: string;
  /** Expected normal operating band, used by the simulator and charts. */
  normalMin: number;
  normalMax: number;
  /** Nominal value while running at rated conditions. */
  nominal: number;
  decimals: number;
  thresholds?: SensorThresholds;
  /**
   * Source override for this one sensor. Example: a wind turbine whose dataset
   * has vibration but no wind speed: wind speed stays SIMULATION.
   */
  source?: DataMode;
  /** Caveat about the unit, e.g. when the source dataset does not state it. */
  unitNote?: string;
  /** Overrides the default stopped behaviour for this sensor's kind. */
  whenStopped?: StoppedBehaviour;
  /** Simulated as a function of another sensor instead of independently. */
  dependsOn?: SensorDependency;
  /** Shown first on hover cards and in the site overview. */
  primary?: boolean;
}

export interface SiteArea {
  id: string;
  name: string;
  code: string;
  description: string;
  /** Centre and size on the ground plane (x, z) in metres. */
  center: [number, number];
  size: [number, number];
}

export interface DatasetReference {
  name: string;
  description: string;
  readings?: number;
  status: 'planned' | 'imported';
}

/** Results reported by the earlier Colab / Power BI analysis. Shown as reported, not re-verified. */
export interface PriorAnalysis {
  recentAnomalyPercent: number;
  mainEvidence: string;
  maintenancePriority: string;
  method: string;
  source: string;
}

export interface MachineConfig {
  id: string;
  name: string;
  type: MachineType;
  typeLabel: string;
  areaId: string;
  description: string;
  /** Ground position (x, z) in metres and rotation about Y in radians. */
  position: [number, number];
  rotationY: number;
  /** Rated shaft / rotor speed used to scale the animation. */
  nominalRpm: number;
  sensors: SensorDefinition[];
  datasets: DatasetReference[];
  /** Sensor whose value drives the animation speed. Defaults to rated speed while running. */
  animationSensor?: string;
  /** Fixed operating conditions, e.g. for a test rig. */
  conditions?: Array<{ label: string; value: string }>;
  priorAnalysis?: PriorAnalysis;
}

export type SensorLevel = 'normal' | 'warning' | 'critical' | 'unknown';

/** One timestamped set of readings for a machine. */
export interface MachineReading {
  machineId: string;
  /** ISO time the reading was produced. */
  ts: string;
  seq: number;
  mode: DataMode;
  /** Operating state when the reading was taken. */
  state: OperatingState;
  values: Record<string, number | null>;
}

/** Messages pushed over the WebSocket at /ws. */
export type ServerMessage =
  | { type: 'hello'; tickMs: number; states: MachineRuntimeState[]; latest: MachineReading[] }
  | { type: 'tick'; readings: MachineReading[]; states: MachineRuntimeState[] };

/** Runtime state held by the server: the single authoritative machine state. */
export interface MachineRuntimeState {
  id: string;
  state: OperatingState;
  /** Current speed of the animated rotating part, in rpm. 0 when not running. */
  rpm: number;
  dataMode: DataMode;
  updatedAt: string;
  note?: string;
}

export type Role = 'visitor' | 'operator' | 'engineer' | 'supervisor' | 'admin';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}
