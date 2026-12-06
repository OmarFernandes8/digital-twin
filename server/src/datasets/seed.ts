import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { DatasetRow, DatasetSummary, ExternalReport } from '@dt/shared';
import { parseCsv, toNumber } from './csv';
import { getDataset, insertDataset } from './repository';

/**
 * Loads the project datasets from /data the first time the server starts.
 * Each file is mapped to exactly one machine; values are never shared between machines.
 */
const YEAR_SECONDS = 365.25 * 24 * 3600;

export function findDataDir(): string | null {
  const candidates = [process.env.DATASETS_DIR, path.resolve(process.cwd(), '../data'), path.resolve(process.cwd(), 'data')];
  return candidates.find((c): c is string => !!c && existsSync(path.join(c, 'wind_turbines'))) ?? null;
}

function table(file: string): Array<Record<string, string>> {
  const [header, ...rows] = parseCsv(readFileSync(file, 'utf8'));
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

const summaryBase = (s: Omit<DatasetSummary, 'origin' | 'createdAt' | 'createdBy' | 'rowCount'>): DatasetSummary => ({
  ...s,
  origin: 'seed',
  rowCount: 0,
  createdAt: new Date().toISOString(),
  createdBy: null,
});

function seedWindTurbines(dir: string): void {
  const file = path.join(dir, 'wind_turbines', 'Two_Wind_Turbines_Readings.csv');
  const all = table(file);
  const pairs: Array<[string, string, string]> = [
    ['Machine 1', 'WT-001', 'wt1-sweden'],
    ['Machine 2', 'WT-002', 'wt2-sweden'],
  ];
  for (const [sourceMachine, machineId, id] of pairs) {
    if (getDataset(id)) continue;
    const src = all.filter((r) => r.Machine === sourceMachine);
    src.sort((a, b) => Number(a.Time_Years) - Number(b.Time_Years));
    const rows: DatasetRow[] = src.map((r, i) => ({
      i,
      t: Math.round(Number(r.Time_Years) * YEAR_SECONDS),
      ref: i + 1,
      values: {
        rpm: toNumber(r.Speed_RPM),
        vibration_rms: toNumber(r.Vibration_RMS),
        kurtosis: toNumber(r.Vibration_Kurtosis),
        crest_factor: toNumber(r.Vibration_Crest_Factor),
      },
    }));
    insertDataset(
      summaryBase({
        id,
        machineId,
        name: `Wind turbine dataset (Northern Sweden), ${sourceMachine}`,
        sourceFile: 'data/wind_turbines/Two_Wind_Turbines_Readings.csv',
        timeBasis: 'elapsed_seconds',
        intervalSeconds: null,
        sensors: ['rpm', 'vibration_rms', 'kurtosis', 'crest_factor'],
        notes: [
          `Rows where Machine = "${sourceMachine}" only.`,
          'Time is elapsed time from the first reading (no calendar dates in the source).',
          'Vibration RMS unit and the measured shaft are not specified in the source.',
          'Wind speed and power output are not in the dataset.',
        ],
      }),
      rows,
    );
  }
}

function seedPronostia(dir: string): void {
  const id = 'pronostia-b11';
  if (getDataset(id)) return;
  const file = path.join(dir, 'pronostia', 'PRONOSTIA_Bearing1_1_Features.csv');
  const src = table(file).sort((a, b) => Number(a.Recording) - Number(b.Recording));
  const first = Number(src[0].Recording);
  const rows: DatasetRow[] = src.map((r, i) => ({
    i,
    t: (Number(r.Recording) - first) * 10,
    ref: Number(r.Recording),
    values: {
      rms_h: toNumber(r.RMS_H),
      rms_v: toNumber(r.RMS_V),
      kurtosis_h: toNumber(r.Kurtosis_H),
      kurtosis_v: toNumber(r.Kurtosis_V),
      crest_factor_h: toNumber(r.CrestFactor_H),
    },
    labels: {
      rms_combined: Number(r.RMS_Combined),
      source_status: r.Vibration_Status,
      source_warning: r.Warning_Level,
    },
  }));

  const reportFile = path.join(dir, 'pronostia', 'PRONOSTIA_AI_Final_Reports.csv');
  const reports: ExternalReport[] = existsSync(reportFile)
    ? table(reportFile).map((r) => ({
        id: `${id}-incident-${Number(r.Incident_ID)}`,
        datasetId: id,
        startRef: Number(r.Start_Recording),
        endRef: Number(r.End_Recording),
        source: r.Report_Source,
        status: r.Staff_Approval,
        summary: r.AI_Report,
        causes: r.Possible_Causes.split(';').map((c) => c.trim()).filter(Boolean),
        actions: [r.Recommended_Option_1, r.Recommended_Option_2, r.Recommended_Option_3].filter(Boolean),
        evidence: {
          warningReadings: Number(r.Warning_Readings),
          maxRmsCombined: Number(r.Max_RMS),
          averageRmsCombined: Number(r.Average_RMS),
          maxKurtosisH: Number(r.Max_Kurtosis_H),
          maxKurtosisV: Number(r.Max_Kurtosis_V),
        },
      }))
    : [];

  insertDataset(
    summaryBase({
      id,
      machineId: 'BR-001',
      name: 'PRONOSTIA Bearing1_1 vibration features',
      sourceFile: 'data/pronostia/PRONOSTIA_Bearing1_1_Features.csv',
      timeBasis: 'recording',
      intervalSeconds: 10,
      sensors: ['rms_h', 'rms_v', 'kurtosis_h', 'kurtosis_v', 'crest_factor_h'],
      notes: [
        'Recordings 1–1,655; recordings 1648, 1652 and 1654 are missing from the file.',
        'Source label "Incomplete - Recovered Data": the file ends before the end of the run-to-failure test.',
        'Time assumes the PRONOSTIA acquisition interval of one recording every 10 s.',
        `${reports.length} incident reports generated by an AI model are attached, all pending staff review.`,
      ],
    }),
    rows,
    reports,
  );
}

/** Returns the dataset ids that are present after seeding. */
export function seedDatasets(): string[] {
  const dir = findDataDir();
  if (!dir) {
    console.warn('[seed] data directory not found; historical datasets not loaded');
    return [];
  }
  seedWindTurbines(dir);
  seedPronostia(dir);
  return ['wt1-sweden', 'wt2-sweden', 'pronostia-b11'].filter((id) => !!getDataset(id));
}
