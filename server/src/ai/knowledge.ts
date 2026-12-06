import type { MachineConfig, MachineType, PriorityLevel, SensorDefinition, TaskType } from '@dt/shared';

/**
 * Engineering rule base for the rule-based assistant, alert actions and reports.
 *
 * Each rule lists causes that are commonly associated with a symptom on a type of
 * machine. They are possibilities to check, never a diagnosis: the data on this
 * site cannot confirm any of them.
 */

export type Direction = 'high' | 'low';

export interface CauseRule {
  causes: string[];
  actions: Array<{ action: string; type: TaskType }>;
}

const ROTATING: MachineType[] = ['electric_motor', 'gearbox', 'generator', 'cooling_fan', 'centrifugal_pump', 'hydraulic_pump', 'water_pump', 'air_compressor', 'wind_turbine', 'conveyor', 'cnc', 'bearing_rig'];

interface Entry {
  types: MachineType[];
  kind: SensorDefinition['kind'];
  direction: Direction;
  /** Optional sensor key, when the rule applies to a specific statistic. */
  key?: RegExp;
  rule: CauseRule;
}

const RULES: Entry[] = [
  {
    // The PRONOSTIA rig loads a single test bearing: no gears, no oil circuit.
    types: ['bearing_rig'],
    kind: 'statistic',
    direction: 'high',
    key: /kurtosis/,
    rule: {
      causes: [
        'Impulsive impacts typical of a rolling-element bearing defect (spall or pitting) in the test bearing',
        'Measurement artefact: sensor mounting, cable or a single transient',
      ],
      actions: [
        { action: 'Review the raw vibration waveform and envelope spectrum for bearing defect frequencies', type: 'inspection' },
        { action: 'Verify the accelerometer mounting and cabling before acting on the result', type: 'inspection' },
      ],
    },
  },
  {
    types: ['wind_turbine', 'gearbox'],
    kind: 'statistic',
    direction: 'high',
    key: /kurtosis/,
    rule: {
      causes: [
        'Impulsive impacts typical of an early rolling-element bearing defect (spall or pitting)',
        'Local gear tooth damage producing short impacts',
        'Debris or contamination in the lubricant',
        'Measurement artefact: sensor mounting, cable or a single transient',
      ],
      actions: [
        { action: 'Review the raw vibration waveform and envelope spectrum for bearing defect frequencies', type: 'inspection' },
        { action: 'Check the lubricant condition and take an oil sample for debris analysis', type: 'lubrication' },
        { action: 'Verify the accelerometer mounting and cabling before acting on the result', type: 'inspection' },
      ],
    },
  },
  {
    types: ['wind_turbine', 'bearing_rig'],
    kind: 'statistic',
    direction: 'high',
    key: /crest/,
    rule: {
      causes: ['Isolated impacts on a low background level, often an early bearing defect', 'Intermittent looseness or rubbing'],
      actions: [{ action: 'Trend the crest factor together with RMS: a later fall in crest factor while RMS rises can indicate defect growth', type: 'inspection' }],
    },
  },
  {
    types: ['wind_turbine'],
    kind: 'vibration',
    direction: 'high',
    rule: {
      causes: [
        'Rotor or drivetrain imbalance (vibration higher than expected for the speed)',
        'Shaft misalignment between gearbox and generator',
        'Progressing bearing wear',
        'Loose mounting or structural resonance at certain speeds',
      ],
      actions: [
        { action: 'Compare vibration at matched speeds with earlier periods and with the other turbine', type: 'inspection' },
        { action: 'Inspect drivetrain alignment and bearing condition at the next service window', type: 'inspection' },
        { action: 'Check bolt torque on the main bearing and gearbox mounts', type: 'adjustment' },
      ],
    },
  },
  {
    types: ['bearing_rig'],
    kind: 'vibration',
    direction: 'high',
    rule: {
      causes: ['Bearing degradation progressing toward failure (run-to-failure test)', 'Increasing clearance or surface damage in the test bearing'],
      actions: [
        { action: 'Treat a sustained rise in RMS with rising kurtosis as degradation: plan bearing replacement', type: 'replacement' },
        { action: 'Shorten the monitoring interval while the trend continues', type: 'inspection' },
      ],
    },
  },
  {
    types: ROTATING,
    kind: 'vibration',
    direction: 'high',
    rule: {
      causes: ['Bearing wear or lubrication problem', 'Imbalance', 'Misalignment of the coupling', 'Mechanical looseness (mounts, foot bolts)'],
      actions: [
        { action: 'Inspect the bearings and check lubrication (quantity and condition)', type: 'inspection' },
        { action: 'Check coupling alignment and foundation bolt tightness', type: 'adjustment' },
        { action: 'Take a vibration spectrum to separate imbalance (1× speed) from misalignment (2×) and bearing frequencies', type: 'inspection' },
      ],
    },
  },
  {
    types: ['gearbox'],
    kind: 'statistic',
    direction: 'high',
    rule: {
      causes: ['Gear tooth wear or a chipped tooth', 'Bearing damage inside the gearbox'],
      actions: [{ action: 'Inspect gear teeth through the inspection cover and check the oil for metal particles', type: 'inspection' }],
    },
  },
  {
    types: ['electric_motor', 'generator'],
    kind: 'temperature',
    direction: 'high',
    rule: {
      causes: ['Overload or high current', 'Blocked cooling air path or failed cooling fan', 'Bearing friction from poor lubrication', 'Supply problem (voltage imbalance)'],
      actions: [
        { action: 'Check the cooling fan and clean the air inlets and fins', type: 'inspection' },
        { action: 'Compare phase currents and load with the rated values', type: 'inspection' },
        { action: 'Re-grease the bearings according to the lubrication schedule', type: 'lubrication' },
      ],
    },
  },
  {
    types: ['gearbox'],
    kind: 'temperature',
    direction: 'high',
    rule: {
      causes: ['Lubricant degraded or low oil level', 'Overload', 'Increased friction from wear'],
      actions: [
        { action: 'Check the oil level and condition; change the oil if degraded', type: 'lubrication' },
        { action: 'Check the oil cooler and breather', type: 'inspection' },
      ],
    },
  },
  {
    types: ['air_compressor'],
    kind: 'temperature',
    direction: 'high',
    rule: {
      causes: ['Fouled or blocked aftercooler / oil cooler', 'Low compressor oil level', 'High ambient temperature or poor room ventilation'],
      actions: [
        { action: 'Clean the cooler fins and check the cooling fan', type: 'inspection' },
        { action: 'Check the oil level and the thermostatic valve', type: 'lubrication' },
      ],
    },
  },
  {
    types: ['air_compressor', 'cooling_fan'],
    kind: 'flow',
    direction: 'low',
    rule: {
      causes: ['Clogged intake filter', 'Worn or slipping drive belt', 'Leak downstream'],
      actions: [
        { action: 'Inspect and replace the intake filter', type: 'replacement' },
        { action: 'Check drive belt tension and wear', type: 'adjustment' },
      ],
    },
  },
  {
    types: ['centrifugal_pump', 'water_pump'],
    kind: 'flow',
    direction: 'low',
    rule: {
      causes: ['Cavitation from low suction pressure', 'Clogged suction strainer', 'Impeller wear', 'Partly closed valve'],
      actions: [
        { action: 'Check suction pressure, the suction strainer and the inlet valve position', type: 'inspection' },
        { action: 'Listen for cavitation noise and inspect the impeller at the next stop', type: 'inspection' },
      ],
    },
  },
  {
    types: ['centrifugal_pump', 'water_pump', 'hydraulic_pump'],
    kind: 'pressure',
    direction: 'low',
    rule: {
      causes: ['Cavitation or air in the suction line', 'Internal leakage or worn wear rings', 'Leak in the discharge line'],
      actions: [{ action: 'Check the suction line for air ingress and inspect seals and wear rings', type: 'inspection' }],
    },
  },
  {
    types: ['hydraulic_pump'],
    kind: 'pressure',
    direction: 'high',
    rule: {
      causes: ['Relief valve setting or blocked return line', 'Contaminated or cold oil'],
      actions: [{ action: 'Check the relief valve setting and the return filter', type: 'inspection' }],
    },
  },
  {
    types: ROTATING,
    kind: 'current',
    direction: 'high',
    rule: {
      causes: ['Mechanical overload or increased friction', 'Supply voltage problem'],
      actions: [{ action: 'Compare current with load and check for binding in the driven equipment', type: 'inspection' }],
    },
  },
  {
    types: ROTATING,
    kind: 'speed',
    direction: 'low',
    rule: {
      causes: ['Overload or belt slip', 'Supply or drive problem'],
      actions: [{ action: 'Check load, belt tension and drive settings', type: 'inspection' }],
    },
  },
  {
    types: ROTATING,
    kind: 'temperature',
    direction: 'high',
    rule: {
      causes: ['Increased friction or poor lubrication', 'Cooling problem', 'Overload'],
      actions: [{ action: 'Check lubrication, cooling and load', type: 'inspection' }],
    },
  },
  {
    types: ROTATING,
    kind: 'load',
    direction: 'high',
    rule: {
      causes: ['Process overload', 'Mechanical binding or a worn tool'],
      actions: [{ action: 'Check the process load and the condition of tools or the driven mechanism', type: 'inspection' }],
    },
  },
];

const GENERIC: CauseRule = {
  causes: ['Change in operating conditions', 'Developing mechanical or process problem', 'Sensor or measurement fault'],
  actions: [{ action: 'Inspect the machine and verify the sensor before taking further action', type: 'inspection' }],
};

/** Causes and actions for a sensor moving in a direction on a machine. The first matching rule wins. */
export function rulesFor(machine: MachineConfig, sensor: SensorDefinition, direction: Direction): CauseRule {
  const hit = RULES.find(
    (r) => r.kind === sensor.kind && r.direction === direction && r.types.includes(machine.type) && (!r.key || r.key.test(sensor.key)),
  );
  return hit?.rule ?? GENERIC;
}

/** Combined symptom: low flow with low pressure and higher vibration on a pump suggests cavitation first. */
export function combinedPattern(machine: MachineConfig, symptoms: Array<{ kind: SensorDefinition['kind']; direction: Direction }>): string | null {
  const has = (k: SensorDefinition['kind'], d: Direction) => symptoms.some((s) => s.kind === k && s.direction === d);
  if (['centrifugal_pump', 'water_pump'].includes(machine.type) && has('flow', 'low') && has('pressure', 'low') && has('vibration', 'high')) {
    return 'Low flow, low pressure and higher vibration together are the typical pattern of cavitation or a restricted suction.';
  }
  if (has('vibration', 'high') && has('temperature', 'high')) {
    return 'Vibration and temperature rising together often point to a bearing or lubrication problem rather than a sensor fault.';
  }
  if (machine.type === 'gearbox' && has('vibration', 'high') && has('statistic', 'high')) {
    return 'Higher RMS together with higher kurtosis suggests impacts from a localised defect (bearing or gear tooth).';
  }
  if (machine.type === 'air_compressor' && has('temperature', 'high') && has('flow', 'low')) {
    return 'Higher temperature with lower airflow points to a cooling or intake restriction.';
  }
  return null;
}

/** Priority of an action, from the severity of the evidence behind it. */
export function actionPriority(severity: 'warning' | 'critical' | 'trend'): PriorityLevel {
  return severity === 'critical' ? 'urgent' : severity === 'warning' ? 'high' : 'medium';
}
