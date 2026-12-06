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
  | 'water_pump';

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

export interface SensorDefinition {
  key: string;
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
  /** Set when the unit must still be confirmed against the source dataset. */
  unitToConfirm?: boolean;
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
}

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
