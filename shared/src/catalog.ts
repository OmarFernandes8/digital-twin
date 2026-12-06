import type { MachineConfig, SensorDefinition, SiteArea } from './types';

/**
 * Site layout and machine catalogue.
 *
 * Thresholds are configured demonstration limits informed by common practice
 * (for example ISO 10816-3 vibration zones for medium machines). They are not
 * manufacturer limits for any real asset. Wind turbine and bearing rig ranges are
 * derived from the project datasets in /data. The UI reads this through the API.
 */

export const SITE_NAME = 'GIU Demonstration Industrial Site';

/** Ambient temperature the simulator cools stopped machines toward, in °C. */
export const AMBIENT_TEMPERATURE = 25;

export const SITE_AREAS: SiteArea[] = [
  {
    id: 'wind-farm',
    code: 'A',
    name: 'Wind Farm',
    description: 'Two on-site wind turbines feeding the plant grid.',
    center: [-22, -46],
    size: [60, 26],
  },
  {
    id: 'utilities',
    code: 'B',
    name: 'Power & Utilities',
    description: 'Backup generation, compressed air and process cooling.',
    center: [-32, 6],
    size: [24, 26],
  },
  {
    id: 'production',
    code: 'C',
    name: 'Production Hall',
    description: 'Drive train, material handling, machining and the bearing test rig.',
    center: [6, 6],
    size: [36, 26],
  },
  {
    id: 'pumping',
    code: 'D',
    name: 'Pumping & Hydraulics',
    description: 'Process water, cooling water and hydraulic power.',
    center: [42, 6],
    size: [24, 26],
  },
];

// Reusable vibration definition (velocity RMS, ISO 10816-3 style zones).
const vibration = (overrides: Partial<SensorDefinition> = {}): SensorDefinition => ({
  key: 'vibration',
  kind: 'vibration',
  label: 'Vibration (velocity RMS)',
  unit: 'mm/s',
  normalMin: 0.8,
  normalMax: 2.8,
  nominal: 1.6,
  decimals: 2,
  thresholds: { direction: 'high', warnHigh: 4.5, critHigh: 7.1 },
  ...overrides,
});

const WT_DATASET = 'Two_Wind_Turbines_Readings.csv';

/**
 * Wind turbine sensors. Speed, kurtosis and crest factor ranges come from the
 * 5th–95th percentiles of the dataset; vibration RMS follows RPM through a
 * least-squares line fitted separately for each machine.
 */
const windTurbineSensors = (fit: { a: number; b: number; sd: number; machine: string }): SensorDefinition[] => [
  {
    key: 'wind_speed', kind: 'environment', label: 'Wind speed', unit: 'm/s',
    normalMin: 4, normalMax: 14, nominal: 8.5, decimals: 1, source: 'SIMULATION', whenStopped: 'continue',
  },
  {
    key: 'rpm', kind: 'speed', label: 'Shaft speed', unit: 'rpm', unitNote: 'The dataset does not state which shaft.',
    normalMin: 714, normalMax: 1163, nominal: 890, decimals: 0, primary: true,
    dependsOn: { from: 'wind_speed', a: 50, b: 470, noiseSd: 15, min: 700, max: 1220,
      basis: 'Simulated mapping of wind speed onto the 700–1,220 rpm range observed in the dataset.' },
  },
  {
    key: 'vibration_rms', kind: 'vibration', label: 'Vibration RMS', unit: '', unitNote: 'Unit not specified in the source dataset.',
    normalMin: 0.15, normalMax: 2.2, nominal: 0.77, decimals: 3, primary: true,
    dependsOn: { from: 'rpm', a: fit.a, b: fit.b, noiseSd: fit.sd, min: 0.1,
      basis: `Least-squares fit of RMS against RPM for ${fit.machine} in ${WT_DATASET}.` },
  },
  {
    key: 'kurtosis', kind: 'statistic', label: 'Kurtosis', unit: '',
    normalMin: 2.6, normalMax: 3.3, nominal: 2.92, decimals: 2, primary: true,
    thresholds: { direction: 'high', warnHigh: 4.5, critHigh: 6 },
  },
  {
    key: 'crest_factor', kind: 'statistic', label: 'Crest factor', unit: '',
    normalMin: 3.3, normalMax: 4.8, nominal: 3.95, decimals: 2,
    thresholds: { direction: 'high', warnHigh: 5.5, critHigh: 7 },
  },
  {
    key: 'power_output', kind: 'power', label: 'Power output', unit: 'kW',
    normalMin: 150, normalMax: 1800, nominal: 700, decimals: 0, source: 'SIMULATION',
    dependsOn: { from: 'wind_speed', a: 1.157, b: 0, exponent: 3, noiseSd: 25, min: 0, max: 2000,
      basis: 'Simulated cubic power curve, 2 MW rated at 12 m/s.' },
  },
];

export const MACHINES: MachineConfig[] = [
  {
    id: 'WT-001',
    name: 'Wind Turbine 1',
    type: 'wind_turbine',
    typeLabel: 'Wind Turbine',
    areaId: 'wind-farm',
    description: 'Horizontal-axis wind turbine. Paired with Machine 1 of the Northern Sweden wind turbine dataset.',
    position: [-34, -46],
    rotationY: 0.25,
    nominalRpm: 890,
    animationSensor: 'rpm',
    sensors: windTurbineSensors({ a: 0.003899, b: -2.6803, sd: 0.258, machine: 'Machine 1' }),
    datasets: [
      {
        name: 'Wind turbine dataset (Northern Sweden), Machine 1',
        description: 'Speed, vibration RMS, kurtosis and crest factor over 3.84 years (elapsed time, no calendar dates), mostly every 12 hours.',
        readings: 2982,
        status: 'imported',
      },
    ],
    priorAnalysis: {
      recentAnomalyPercent: 12.37,
      mainEvidence: 'Unusual vibration kurtosis',
      maintenancePriority: 'Review and monitor',
      method: 'Isolation Forest (Google Colab)',
      source: 'Reported by the previous analysis; not re-verified from the uploaded files.',
    },
  },
  {
    id: 'WT-002',
    name: 'Wind Turbine 2',
    type: 'wind_turbine',
    typeLabel: 'Wind Turbine',
    areaId: 'wind-farm',
    description: 'Horizontal-axis wind turbine. Paired with Machine 2 of the Northern Sweden wind turbine dataset.',
    position: [-8, -48],
    rotationY: 0.25,
    nominalRpm: 890,
    animationSensor: 'rpm',
    sensors: windTurbineSensors({ a: 0.002938, b: -1.9061, sd: 0.212, machine: 'Machine 2' }),
    datasets: [
      {
        name: 'Wind turbine dataset (Northern Sweden), Machine 2',
        description: 'Speed, vibration RMS, kurtosis and crest factor over 3.85 years (elapsed time, no calendar dates), mostly every 12 hours.',
        readings: 3005,
        status: 'imported',
      },
    ],
    priorAnalysis: {
      recentAnomalyPercent: 14.95,
      mainEvidence: 'RMS elevated relative to RPM',
      maintenancePriority: 'Review first',
      method: 'Isolation Forest (Google Colab)',
      source: 'Reported by the previous analysis; not re-verified from the uploaded files.',
    },
  },
  {
    id: 'MT-001',
    name: 'Industrial Electric Motor',
    type: 'electric_motor',
    typeLabel: 'Electric Motor',
    areaId: 'production',
    description: '75 kW, 4-pole induction motor driving the main gearbox.',
    position: [-6, 0],
    rotationY: 0,
    nominalRpm: 1480,
    animationSensor: 'rpm',
    sensors: [
      { key: 'rpm', kind: 'speed', label: 'Speed', unit: 'rpm', normalMin: 1470, normalMax: 1490, nominal: 1480, decimals: 0, primary: true,
        thresholds: { direction: 'low', warnLow: 1440, critLow: 1400 } },
      { ...vibration(), primary: true },
      { key: 'temperature', kind: 'temperature', label: 'Winding temperature', unit: '°C', normalMin: 65, normalMax: 80, nominal: 72, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 110, critHigh: 130 } },
      { key: 'current', kind: 'current', label: 'Phase current', unit: 'A', normalMin: 112, normalMax: 135, nominal: 125, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 145, critHigh: 160 } },
      { key: 'voltage', kind: 'voltage', label: 'Line voltage', unit: 'V', normalMin: 392, normalMax: 408, nominal: 400, decimals: 0, whenStopped: 'hold',
        thresholds: { direction: 'both', warnLow: 380, warnHigh: 420, critLow: 360, critHigh: 440 } },
    ],
    datasets: [],
  },
  {
    id: 'GB-001',
    name: 'Industrial Gearbox',
    type: 'gearbox',
    typeLabel: 'Gearbox',
    areaId: 'production',
    description: 'Two-stage helical gearbox between MT-001 and the conveyor drive.',
    position: [1, 0],
    rotationY: 0,
    nominalRpm: 1480,
    animationSensor: 'rpm',
    sensors: [
      { key: 'rpm', kind: 'speed', label: 'Input speed', unit: 'rpm', normalMin: 1470, normalMax: 1490, nominal: 1480, decimals: 0, primary: true },
      { ...vibration({ key: 'rms', label: 'Vibration RMS' }), primary: true },
      { key: 'oil_temperature', kind: 'temperature', label: 'Oil temperature', unit: '°C', normalMin: 50, normalMax: 66, nominal: 58, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 85, critHigh: 95 } },
      { key: 'kurtosis', kind: 'statistic', label: 'Kurtosis', unit: '', normalMin: 2.7, normalMax: 3.4, nominal: 3.0, decimals: 2,
        thresholds: { direction: 'high', warnHigh: 4.5, critHigh: 6 } },
    ],
    datasets: [],
  },
  {
    id: 'CV-001',
    name: 'Conveyor Belt',
    type: 'conveyor',
    typeLabel: 'Conveyor',
    areaId: 'production',
    description: 'Flat belt conveyor moving products from machining to dispatch.',
    position: [12, 0],
    rotationY: 0,
    nominalRpm: 60,
    animationSensor: 'belt_speed',
    sensors: [
      { key: 'belt_speed', kind: 'speed', label: 'Belt speed', unit: 'm/s', normalMin: 1.4, normalMax: 1.6, nominal: 1.5, decimals: 2, primary: true,
        thresholds: { direction: 'low', warnLow: 1.1, critLow: 0.8 } },
      { key: 'motor_current', kind: 'current', label: 'Drive motor current', unit: 'A', normalMin: 13, normalMax: 19, nominal: 16, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 22, critHigh: 26 } },
      { key: 'load', kind: 'load', label: 'Load', unit: 't/h', normalMin: 25, normalMax: 45, nominal: 36, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 55, critHigh: 65 } },
      { ...vibration(), primary: true },
    ],
    datasets: [],
  },
  {
    id: 'CNC-001',
    name: 'CNC Machine',
    type: 'cnc',
    typeLabel: 'CNC Machining Centre',
    areaId: 'production',
    description: 'Three-axis vertical machining centre.',
    position: [4, 10],
    rotationY: Math.PI,
    nominalRpm: 8000,
    animationSensor: 'spindle_rpm',
    sensors: [
      { key: 'spindle_rpm', kind: 'speed', label: 'Spindle speed', unit: 'rpm', normalMin: 6500, normalMax: 9500, nominal: 8000, decimals: 0, primary: true },
      { key: 'spindle_load', kind: 'load', label: 'Spindle load', unit: '%', normalMin: 35, normalMax: 72, nominal: 55, decimals: 0, primary: true,
        thresholds: { direction: 'high', warnHigh: 85, critHigh: 95 } },
      { ...vibration({ normalMax: 2.0, nominal: 1.1, thresholds: { direction: 'high', warnHigh: 3.5, critHigh: 5.5 } }), primary: true },
      { key: 'temperature', kind: 'temperature', label: 'Spindle temperature', unit: '°C', normalMin: 32, normalMax: 40, nominal: 36, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 50, critHigh: 60 } },
    ],
    datasets: [],
  },
  {
    id: 'BR-001',
    name: 'Bearing Test Rig (PRONOSTIA)',
    type: 'bearing_rig',
    typeLabel: 'Bearing Test Rig',
    areaId: 'production',
    description:
      'Accelerated bearing degradation rig modelled on the PRONOSTIA platform. Paired with test bearing Bearing1_1. Its data comes from a laboratory test, not from another machine on this site.',
    position: [16, 10],
    rotationY: Math.PI,
    nominalRpm: 1800,
    animationSensor: 'rpm',
    conditions: [
      { label: 'Test bearing', value: 'Bearing1_1 (ball bearing)' },
      { label: 'Operating condition', value: '1 · 1,800 rpm · 4,000 N radial load (PRONOSTIA)' },
      { label: 'Recording interval', value: 'One 0.1 s vibration snapshot every 10 s (PRONOSTIA)' },
    ],
    sensors: [
      { key: 'rms_h', kind: 'vibration', label: 'Horizontal vibration RMS', unit: 'g', normalMin: 0.31, normalMax: 0.45, nominal: 0.37, decimals: 3, primary: true,
        thresholds: { direction: 'high', warnHigh: 0.6, critHigh: 1.0 } },
      { key: 'rms_v', kind: 'vibration', label: 'Vertical vibration RMS', unit: 'g', normalMin: 0.33, normalMax: 0.47, nominal: 0.38, decimals: 3, primary: true,
        thresholds: { direction: 'high', warnHigh: 0.6, critHigh: 1.0 } },
      { key: 'kurtosis_h', kind: 'statistic', label: 'Horizontal kurtosis', unit: '', normalMin: 2.9, normalMax: 3.4, nominal: 3.1, decimals: 2, primary: true,
        thresholds: { direction: 'high', warnHigh: 4.5, critHigh: 8 } },
      { key: 'kurtosis_v', kind: 'statistic', label: 'Vertical kurtosis', unit: '', normalMin: 2.9, normalMax: 3.4, nominal: 3.1, decimals: 2,
        thresholds: { direction: 'high', warnHigh: 4.5, critHigh: 8 } },
      { key: 'crest_factor_h', kind: 'statistic', label: 'Horizontal crest factor', unit: '', normalMin: 3.4, normalMax: 4.4, nominal: 3.85, decimals: 2,
        thresholds: { direction: 'high', warnHigh: 6, critHigh: 10 } },
      { key: 'rpm', kind: 'speed', label: 'Shaft speed', unit: 'rpm', normalMin: 1795, normalMax: 1805, nominal: 1800, decimals: 0 },
    ],
    datasets: [
      {
        name: 'PRONOSTIA Bearing1_1 vibration features',
        description:
          'RMS, peak, kurtosis and crest factor for horizontal and vertical channels, recordings 1–1,655 (3 missing). Marked incomplete: the file ends before the end of the run-to-failure test.',
        readings: 1652,
        status: 'imported',
      },
      {
        name: 'PRONOSTIA AI incident reports',
        description: '7 incident reports generated by Qwen2.5-1.5B-Instruct from the readings above, all pending staff review.',
        readings: 7,
        status: 'imported',
      },
    ],
  },
  {
    id: 'GN-001',
    name: 'Industrial Generator',
    type: 'generator',
    typeLabel: 'Generator',
    areaId: 'utilities',
    description: '500 kVA diesel standby generator set.',
    position: [-37, 0],
    rotationY: 0,
    nominalRpm: 1500,
    sensors: [
      { key: 'voltage', kind: 'voltage', label: 'Output voltage', unit: 'V', normalMin: 396, normalMax: 404, nominal: 400, decimals: 0, primary: true,
        thresholds: { direction: 'both', warnLow: 380, warnHigh: 420, critLow: 360, critHigh: 440 } },
      { key: 'current', kind: 'current', label: 'Output current', unit: 'A', normalMin: 380, normalMax: 560, nominal: 480, decimals: 0,
        thresholds: { direction: 'high', warnHigh: 680, critHigh: 720 } },
      { key: 'power_output', kind: 'power', label: 'Active power', unit: 'kW', normalMin: 230, normalMax: 360, nominal: 300, decimals: 0, primary: true,
        thresholds: { direction: 'high', warnHigh: 420, critHigh: 450 } },
      { key: 'frequency', kind: 'frequency', label: 'Frequency', unit: 'Hz', normalMin: 49.85, normalMax: 50.15, nominal: 50, decimals: 2, primary: true,
        thresholds: { direction: 'both', warnLow: 49.5, warnHigh: 50.5, critLow: 49, critHigh: 51 } },
      { key: 'temperature', kind: 'temperature', label: 'Winding temperature', unit: '°C', normalMin: 75, normalMax: 95, nominal: 85, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 125, critHigh: 145 } },
    ],
    datasets: [],
  },
  {
    id: 'CP-001',
    name: 'Air Compressor',
    type: 'air_compressor',
    typeLabel: 'Air Compressor',
    areaId: 'utilities',
    description: 'Oil-injected rotary screw compressor for plant air.',
    position: [-27, 0],
    rotationY: 0,
    nominalRpm: 2950,
    sensors: [
      { key: 'air_pressure', kind: 'pressure', label: 'Discharge pressure', unit: 'bar', normalMin: 7.1, normalMax: 7.9, nominal: 7.5, decimals: 2, primary: true,
        thresholds: { direction: 'both', warnLow: 6.2, warnHigh: 8.8, critLow: 5.5, critHigh: 9.5 } },
      { key: 'temperature', kind: 'temperature', label: 'Discharge temperature', unit: '°C', normalMin: 76, normalMax: 88, nominal: 82, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 100, critHigh: 110 } },
      { ...vibration(), primary: true },
      { key: 'airflow', kind: 'flow', label: 'Free air delivery', unit: 'm³/min', normalMin: 11, normalMax: 13, nominal: 12, decimals: 2,
        thresholds: { direction: 'low', warnLow: 9, critLow: 7.5 } },
    ],
    datasets: [],
  },
  {
    id: 'FN-001',
    name: 'Cooling Fan',
    type: 'cooling_fan',
    typeLabel: 'Cooling Fan',
    areaId: 'utilities',
    description: 'Axial fan on the process cooling tower.',
    position: [-32, 12],
    rotationY: 0,
    nominalRpm: 980,
    animationSensor: 'fan_rpm',
    sensors: [
      { key: 'fan_rpm', kind: 'speed', label: 'Fan speed', unit: 'rpm', normalMin: 965, normalMax: 990, nominal: 980, decimals: 0, primary: true,
        thresholds: { direction: 'low', warnLow: 900, critLow: 800 } },
      { ...vibration(), primary: true },
      { key: 'temperature', kind: 'temperature', label: 'Motor temperature', unit: '°C', normalMin: 50, normalMax: 66, nominal: 58, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 90, critHigh: 105 } },
      { key: 'airflow', kind: 'flow', label: 'Airflow', unit: 'm³/s', normalMin: 13.5, normalMax: 16, nominal: 15, decimals: 1,
        thresholds: { direction: 'low', warnLow: 11.5, critLow: 9.5 } },
    ],
    datasets: [],
  },
  {
    id: 'PM-001',
    name: 'Centrifugal Pump',
    type: 'centrifugal_pump',
    typeLabel: 'Centrifugal Pump',
    areaId: 'pumping',
    description: 'End-suction centrifugal pump for process water.',
    position: [36, -2],
    rotationY: 0,
    nominalRpm: 2950,
    sensors: [
      { key: 'flow_rate', kind: 'flow', label: 'Flow rate', unit: 'm³/h', normalMin: 110, normalMax: 130, nominal: 120, decimals: 1, primary: true,
        thresholds: { direction: 'low', warnLow: 90, critLow: 70 } },
      { key: 'pressure', kind: 'pressure', label: 'Discharge pressure', unit: 'bar', normalMin: 5.1, normalMax: 5.9, nominal: 5.5, decimals: 2, primary: true,
        thresholds: { direction: 'low', warnLow: 4.5, critLow: 3.5 } },
      { ...vibration(), primary: true },
      { key: 'temperature', kind: 'temperature', label: 'Bearing temperature', unit: '°C', normalMin: 48, normalMax: 62, nominal: 55, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 80, critHigh: 95 } },
    ],
    datasets: [],
  },
  {
    id: 'HP-001',
    name: 'Hydraulic Pump',
    type: 'hydraulic_pump',
    typeLabel: 'Hydraulic Power Unit',
    areaId: 'pumping',
    description: 'Axial piston pump on a hydraulic power unit with reservoir.',
    position: [46, -2],
    rotationY: 0,
    nominalRpm: 1450,
    sensors: [
      { key: 'hydraulic_pressure', kind: 'pressure', label: 'System pressure', unit: 'bar', normalMin: 172, normalMax: 188, nominal: 180, decimals: 0, primary: true,
        thresholds: { direction: 'both', warnLow: 150, warnHigh: 210, critLow: 130, critHigh: 230 } },
      { key: 'flow_rate', kind: 'flow', label: 'Flow rate', unit: 'L/min', normalMin: 88, normalMax: 100, nominal: 95, decimals: 1, primary: true,
        thresholds: { direction: 'low', warnLow: 75, critLow: 60 } },
      { key: 'temperature', kind: 'temperature', label: 'Oil temperature', unit: '°C', normalMin: 42, normalMax: 54, nominal: 48, decimals: 1, primary: true,
        thresholds: { direction: 'high', warnHigh: 65, critHigh: 75 } },
      vibration(),
    ],
    datasets: [],
  },
  {
    id: 'WP-001',
    name: 'Industrial Water Pump',
    type: 'water_pump',
    typeLabel: 'Water Pump',
    areaId: 'pumping',
    description: 'Split-case pump supplying cooling water to the site.',
    position: [41, 12],
    rotationY: 0,
    nominalRpm: 1480,
    sensors: [
      { key: 'water_flow', kind: 'flow', label: 'Water flow', unit: 'm³/h', normalMin: 185, normalMax: 215, nominal: 200, decimals: 0, primary: true,
        thresholds: { direction: 'low', warnLow: 160, critLow: 130 } },
      { key: 'discharge_pressure', kind: 'pressure', label: 'Discharge pressure', unit: 'bar', normalMin: 5.6, normalMax: 6.4, nominal: 6.0, decimals: 2, primary: true,
        thresholds: { direction: 'low', warnLow: 5.0, critLow: 4.2 } },
      { ...vibration(), primary: true },
      { key: 'motor_temperature', kind: 'temperature', label: 'Motor temperature', unit: '°C', normalMin: 60, normalMax: 76, nominal: 68, decimals: 1,
        thresholds: { direction: 'high', warnHigh: 105, critHigh: 120 } },
    ],
    datasets: [],
  },
];

export function getMachine(id: string): MachineConfig | undefined {
  return MACHINES.find((m) => m.id === id);
}

export function getArea(id: string): SiteArea | undefined {
  return SITE_AREAS.find((a) => a.id === id);
}
