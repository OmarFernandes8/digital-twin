/**
 * Unit conversions accepted by the CSV importer. Each entry converts a source unit
 * into the catalogue unit of the sensor. Anything not listed must already be in
 * the catalogue unit.
 */
type Conv = (v: number) => number;

const TABLE: Record<string, Record<string, Conv>> = {
  'mm/s': { 'in/s': (v) => v * 25.4, 'm/s': (v) => v * 1000 },
  '°C': { '°F': (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15 },
  bar: { psi: (v) => v * 0.0689476, kPa: (v) => v / 100, MPa: (v) => v * 10 },
  'm³/h': { 'L/min': (v) => v * 0.06, 'L/s': (v) => v * 3.6, 'm³/s': (v) => v * 3600 },
  'L/min': { 'm³/h': (v) => v / 0.06, 'L/s': (v) => v * 60 },
  'm³/min': { 'm³/h': (v) => v / 60, 'L/s': (v) => v * 0.06, cfm: (v) => v * 0.0283168 },
  'm³/s': { 'm³/h': (v) => v / 3600 },
  kW: { W: (v) => v / 1000, MW: (v) => v * 1000 },
  rpm: { Hz: (v) => v * 60, 'rad/s': (v) => (v * 60) / (2 * Math.PI) },
  g: { 'm/s²': (v) => v / 9.80665 },
  'm/s': { 'km/h': (v) => v / 3.6 },
  't/h': { 'kg/h': (v) => v / 1000, 'kg/s': (v) => v * 3.6 },
};

/** Units a value for this sensor may be imported in: its own unit first. */
export function unitOptions(targetUnit: string): string[] {
  return [targetUnit, ...Object.keys(TABLE[targetUnit] ?? {})];
}

export function canConvert(from: string, to: string): boolean {
  return from === to || !!TABLE[to]?.[from];
}

export function convertUnit(value: number, from: string, to: string): number {
  if (from === to) return value;
  const f = TABLE[to]?.[from];
  if (!f) throw new Error(`No conversion from "${from}" to "${to}"`);
  return f(value);
}
