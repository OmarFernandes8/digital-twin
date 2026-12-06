import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { canConvert, convertUnit, getMachine, type CsvPreview, type DatasetRow, type DatasetSummary, type ImportReport, type PreviewColumn, type PublicUser } from '@dt/shared';
import { detectDelimiter, parseCsv, toNumber } from './csv';
import { insertDataset } from './repository';
import { analyzeDataset } from './analysis';

export const MAX_CSV_BYTES = 8 * 1024 * 1024;
export const MAX_ROWS = 100_000;

export class ImportError extends Error {
  constructor(message: string, public details: string[] = []) {
    super(message);
  }
}

function load(csv: string) {
  if (Buffer.byteLength(csv, 'utf8') > MAX_CSV_BYTES) throw new ImportError('File is larger than 8 MB.');
  const delimiter = detectDelimiter(csv);
  const [header, ...rows] = parseCsv(csv, delimiter);
  if (!header || header.length < 2) throw new ImportError('The file needs a header row and at least two columns.');
  if (!rows.length) throw new ImportError('The file has a header but no data rows.');
  if (rows.length > MAX_ROWS) throw new ImportError(`The file has ${rows.length.toLocaleString()} rows; the limit is ${MAX_ROWS.toLocaleString()}.`);
  const names = header.map((h) => h.trim());
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  if (dupes.length) throw new ImportError(`Duplicate column names: ${[...new Set(dupes)].join(', ')}`);
  return { header: names, rows, delimiter };
}

/** Describes a CSV so the user can map its columns. Nothing is stored. */
export function previewCsv(csv: string): CsvPreview {
  const { header, rows, delimiter } = load(csv);
  const columns: PreviewColumn[] = header.map((name, c) => {
    let numeric = 0;
    let missing = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const r of rows) {
      const raw = r[c];
      if (raw === undefined || raw.trim() === '') {
        missing++;
        continue;
      }
      const n = toNumber(raw);
      if (n !== null) {
        numeric++;
        if (n < min) min = n;
        if (n > max) max = n;
      }
    }
    return { name, numeric, missing, min: numeric ? min : null, max: numeric ? max : null, sample: rows.slice(0, 3).map((r) => r[c] ?? '') };
  });
  return {
    delimiter: delimiter === '\t' ? 'tab' : delimiter,
    rowCount: rows.length,
    header,
    sample: rows.slice(0, 10),
    columns,
  };
}

export const ImportRequest = z.object({
  machineId: z.string().min(1),
  name: z.string().trim().min(3).max(120),
  sourceFile: z.string().trim().min(1).max(200),
  csv: z.string().min(1),
  time: z.object({
    column: z.string().nullable(),
    basis: z.enum(['timestamp', 'elapsed_seconds', 'recording']),
    /** For elapsed time: the unit of the column. */
    elapsedUnit: z.enum(['seconds', 'minutes', 'hours', 'days', 'years']).default('seconds'),
    /** For recording numbers: seconds between recordings, if known. */
    intervalSeconds: z.number().positive().max(10 * 365 * 86400).nullable().default(null),
  }),
  mapping: z
    .array(z.object({ sensorKey: z.string(), column: z.string(), unit: z.string() }))
    .min(1, 'Map at least one sensor'),
  missing: z.enum(['skip_row', 'leave_empty', 'interpolate']),
  modelFlagColumn: z.string().nullable().default(null),
});
export type ImportRequest = z.infer<typeof ImportRequest>;

const ELAPSED_FACTOR = { seconds: 1, minutes: 60, hours: 3600, days: 86400, years: 365.25 * 86400 };

function parseTimestamp(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d/.test(s) ? s.replace(' ', 'T') : s;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Validates, converts and stores an import, then runs the analysis on it. */
export function importCsv(req: ImportRequest, user: PublicUser): ImportReport {
  const machine = getMachine(req.machineId);
  if (!machine) throw new ImportError(`Unknown machine ${req.machineId}`);
  const { header, rows } = load(req.csv);
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i === -1) throw new ImportError(`Column "${name}" is not in the file.`);
    return i;
  };

  // Mapping checks
  const errors: string[] = [];
  const seenSensors = new Set<string>();
  const maps = req.mapping.map((m) => {
    const sensor = machine.sensors.find((s) => s.key === m.sensorKey);
    if (!sensor) errors.push(`${machine.id} has no sensor "${m.sensorKey}".`);
    if (seenSensors.has(m.sensorKey)) errors.push(`Sensor "${m.sensorKey}" is mapped twice.`);
    seenSensors.add(m.sensorKey);
    if (sensor && !canConvert(m.unit, sensor.unit)) errors.push(`${sensor.label}: no conversion from "${m.unit}" to "${sensor.unit || 'dimensionless'}".`);
    if (req.time.column && m.column === req.time.column) errors.push(`Column "${m.column}" is used as both time and ${m.sensorKey}.`);
    return { ...m, sensor: sensor!, index: header.indexOf(m.column) };
  });
  for (const m of maps) if (m.index === -1) errors.push(`Column "${m.column}" is not in the file.`);
  if (req.time.basis === 'timestamp' && !req.time.column) errors.push('Choose the timestamp column.');
  if (req.time.basis === 'elapsed_seconds' && !req.time.column) errors.push('Choose the elapsed-time column.');
  if (errors.length) throw new ImportError('The import settings are not valid.', errors);

  const timeIdx = req.time.column ? col(req.time.column) : -1;
  const flagIdx = req.modelFlagColumn ? col(req.modelFlagColumn) : -1;
  const report: ImportReport = {
    datasetId: '',
    rowsRead: rows.length,
    rowsImported: 0,
    dropped: { invalidTime: 0, missingValues: 0, duplicateTime: 0 },
    nonNumericCells: 0,
    filledByInterpolation: 0,
    leftEmpty: 0,
    conversions: maps.filter((m) => m.unit !== m.sensor.unit).map((m) => `${m.sensor.label}: ${m.unit} → ${m.sensor.unit}`),
    warnings: [],
  };

  // Parse rows
  type Parsed = { t: number; ref: number | null; values: Record<string, number | null>; flag: number | null; line: number };
  const parsed: Parsed[] = [];
  rows.forEach((r, line) => {
    let t: number | null;
    let ref: number | null = null;
    if (req.time.basis === 'timestamp') t = parseTimestamp(r[timeIdx] ?? '');
    else if (req.time.basis === 'elapsed_seconds') {
      const v = toNumber(r[timeIdx]);
      t = v === null ? null : v * ELAPSED_FACTOR[req.time.elapsedUnit];
    } else {
      const v = timeIdx === -1 ? line + 1 : toNumber(r[timeIdx]);
      ref = v;
      t = v;
    }
    if (t === null) {
      report.dropped.invalidTime++;
      return;
    }
    const values: Record<string, number | null> = {};
    for (const m of maps) {
      const raw = r[m.index];
      const n = toNumber(raw);
      if (n === null && raw !== undefined && raw.trim() !== '' && !/^(nan|null|na|n\/a|-)$/i.test(raw.trim())) report.nonNumericCells++;
      values[m.sensorKey] = n === null ? null : convertUnit(n, m.unit, m.sensor.unit);
    }
    parsed.push({ t, ref, values, flag: flagIdx === -1 ? null : toNumber(r[flagIdx]), line });
  });

  // Order by time, drop duplicate times (keep the first)
  parsed.sort((a, b) => a.t - b.t || a.line - b.line);
  const unique: Parsed[] = [];
  for (const p of parsed) {
    if (unique.length && unique[unique.length - 1].t === p.t) report.dropped.duplicateTime++;
    else unique.push(p);
  }

  // Missing values
  let kept = unique;
  if (req.missing === 'skip_row') {
    kept = unique.filter((p) => Object.values(p.values).every((v) => v !== null));
    report.dropped.missingValues = unique.length - kept.length;
  } else if (req.missing === 'interpolate') {
    for (const m of maps) {
      const k = m.sensorKey;
      for (let i = 0; i < kept.length; i++) {
        if (kept[i].values[k] !== null) continue;
        let a = i - 1;
        while (a >= 0 && kept[a].values[k] === null) a--;
        let b = i + 1;
        while (b < kept.length && kept[b].values[k] === null) b++;
        if (a >= 0 && b < kept.length) {
          const va = kept[a].values[k]!;
          const vb = kept[b].values[k]!;
          const f = (kept[i].t - kept[a].t) / (kept[b].t - kept[a].t || 1);
          kept[i].values[k] = va + (vb - va) * f;
          report.filledByInterpolation++;
        } else report.leftEmpty++; // cannot interpolate at the start or end
      }
    }
  } else {
    report.leftEmpty = kept.reduce((n, p) => n + Object.values(p.values).filter((v) => v === null).length, 0);
  }
  if (!kept.length) throw new ImportError('No rows remain after validation.', [JSON.stringify(report.dropped)]);

  // Plausibility warnings (data is kept, the user is told)
  for (const m of maps) {
    const vals = kept.map((p) => p.values[m.sensorKey]).filter((v): v is number => v !== null);
    if (!vals.length) {
      report.warnings.push(`${m.sensor.label}: no numeric values.`);
      continue;
    }
    const max = Math.max(...vals);
    const min = Math.min(...vals);
    if (max > Math.abs(m.sensor.normalMax) * 20 || min < -Math.abs(m.sensor.normalMax) * 20) {
      report.warnings.push(`${m.sensor.label}: values ${min.toFixed(2)}–${max.toFixed(2)} ${m.sensor.unit} are far from the expected ${m.sensor.normalMin}–${m.sensor.normalMax}. Check the unit.`);
    }
  }

  // Store: elapsed and recording time are kept relative to the first row
  const t0 = req.time.basis === 'timestamp' ? 0 : kept[0].t;
  const interval = req.time.basis === 'recording' ? req.time.intervalSeconds : null;
  const datasetRows: DatasetRow[] = kept.map((p, i) => ({
    i,
    t: req.time.basis === 'recording' ? (p.t - t0) * (interval ?? 1) : p.t - t0,
    ref: p.ref,
    values: p.values,
    ...(p.flag !== null ? { labels: { model_flag: p.flag } } : {}),
  }));
  const id = `import-${randomUUID().slice(0, 8)}`;
  const summary: DatasetSummary = {
    id,
    machineId: machine.id,
    name: req.name,
    origin: 'import',
    sourceFile: req.sourceFile,
    timeBasis: req.time.basis,
    intervalSeconds: interval,
    rowCount: datasetRows.length,
    sensors: maps.map((m) => m.sensorKey),
    notes: [
      `Imported by ${user.name} from ${req.sourceFile}.`,
      `Missing values: ${req.missing.replace('_', ' ')}.`,
      ...(report.conversions.length ? [`Converted: ${report.conversions.join('; ')}.`] : []),
      ...(req.modelFlagColumn ? [`External model flags read from column "${req.modelFlagColumn}".`] : []),
    ],
    createdAt: new Date().toISOString(),
    createdBy: user.email,
  };
  insertDataset(summary, datasetRows);
  analyzeDataset(id);
  report.datasetId = id;
  report.rowsImported = datasetRows.length;
  return report;
}
