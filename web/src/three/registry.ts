import type { ComponentType } from 'react';
import type { MachineType } from '@dt/shared';
import type { ModelProps } from './models/common';
import {
  AirCompressor,
  CentrifugalPump,
  CoolingFan,
  ElectricMotor,
  Gearbox,
  Generator,
  HydraulicPump,
  WaterPump,
  WindTurbine,
} from './models/rotating';
import { BearingRig, CncMachine, Conveyor } from './models/production';

export interface ModelEntry {
  Component: ComponentType<ModelProps>;
  /** Height of the look-at target when focusing the camera. */
  focusHeight: number;
  /** Camera distance when focused. */
  focusDistance: number;
  /** Where the floating label and hover card sit. */
  labelHeight: number;
  /** Radius of the selection / status ring on the ground. */
  ringRadius: number;
}

/** Maps a machine type (from the API) to its 3D model and camera framing. */
export const MODEL_REGISTRY: Record<MachineType, ModelEntry> = {
  wind_turbine: { Component: WindTurbine, focusHeight: 18, focusDistance: 62, labelHeight: 35, ringRadius: 3.2 },
  electric_motor: { Component: ElectricMotor, focusHeight: 1, focusDistance: 9, labelHeight: 2.6, ringRadius: 1.8 },
  gearbox: { Component: Gearbox, focusHeight: 1, focusDistance: 7, labelHeight: 2.6, ringRadius: 1.7 },
  conveyor: { Component: Conveyor, focusHeight: 1, focusDistance: 13, labelHeight: 2.6, ringRadius: 5.4 },
  cnc: { Component: CncMachine, focusHeight: 1.5, focusDistance: 9, labelHeight: 4.2, ringRadius: 2.4 },
  generator: { Component: Generator, focusHeight: 1.3, focusDistance: 11, labelHeight: 3.6, ringRadius: 3.2 },
  air_compressor: { Component: AirCompressor, focusHeight: 1.3, focusDistance: 9, labelHeight: 3.4, ringRadius: 2.6 },
  cooling_fan: { Component: CoolingFan, focusHeight: 4, focusDistance: 15, labelHeight: 7, ringRadius: 3.4 },
  centrifugal_pump: { Component: CentrifugalPump, focusHeight: 0.8, focusDistance: 6.5, labelHeight: 2.4, ringRadius: 1.8 },
  hydraulic_pump: { Component: HydraulicPump, focusHeight: 1, focusDistance: 7, labelHeight: 3, ringRadius: 1.9 },
  bearing_rig: { Component: BearingRig, focusHeight: 1, focusDistance: 7, labelHeight: 3, ringRadius: 2.3 },
  water_pump: { Component: WaterPump, focusHeight: 0.8, focusDistance: 7.5, labelHeight: 2.6, ringRadius: 2.2 },
};
