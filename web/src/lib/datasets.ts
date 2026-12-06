import type { CsvPreview, DatasetPayload, DatasetRow, DatasetSummary, ImportReport } from '@dt/shared';
import { api } from './api';

export interface ImportPayload {
  machineId: string;
  name: string;
  sourceFile: string;
  csv: string;
  time: { column: string | null; basis: 'timestamp' | 'elapsed_seconds' | 'recording'; elapsedUnit: 'seconds' | 'minutes' | 'hours' | 'days' | 'years'; intervalSeconds: number | null };
  mapping: Array<{ sensorKey: string; column: string; unit: string }>;
  missing: 'skip_row' | 'leave_empty' | 'interpolate';
  modelFlagColumn: string | null;
}

export const datasetApi = {
  list: (machineId?: string) => api<DatasetSummary[]>(`/datasets${machineId ? `?machineId=${encodeURIComponent(machineId)}` : ''}`),
  get: (id: string) => api<DatasetPayload>(`/datasets/${encodeURIComponent(id)}`),
  remove: (id: string) => api<{ deleted: string }>(`/datasets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  preview: (csv: string) => api<CsvPreview>('/imports/preview', { method: 'POST', body: JSON.stringify({ csv }) }),
  import: (body: ImportPayload) => api<ImportReport>('/imports', { method: 'POST', body: JSON.stringify(body) }),
};

/** Compact duration: 45 s, 12 min, 5.2 h, 18 days, 1.53 years. */
export function formatDuration(seconds: number): string {
  const s = Math.abs(seconds);
  if (s < 90) return `${s.toFixed(0)} s`;
  if (s < 5400) return `${(s / 60).toFixed(0)} min`;
  if (s < 2 * 86400) return `${(s / 3600).toFixed(1)} h`;
  if (s < 400 * 86400) return `${(s / 86400).toFixed(0)} days`;
  return `${(s / (365.25 * 86400)).toFixed(2)} years`;
}

/** Row times are epoch milliseconds for timestamp datasets and seconds otherwise; this gives seconds. */
export function spanSeconds(summary: DatasetSummary, dt: number): number {
  return summary.timeBasis === 'timestamp' ? dt / 1000 : dt;
}

/** Axis label for the dataset's own time basis. Elapsed and recording times are never shown as calendar dates. */
export function axisTime(summary: DatasetSummary, t: number, span = Infinity): string {
  if (summary.timeBasis === 'timestamp') {
    const d = new Date(t);
    return spanSeconds(summary, span) < 2 * 86400
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
      : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  if (summary.timeBasis === 'recording' && !summary.intervalSeconds) return `#${Math.round(t)}`;
  return formatDuration(t);
}

/** Full time label of one row, in the dataset's own terms. */
export function rowTime(summary: DatasetSummary, row: DatasetRow | undefined): { primary: string; secondary: string } {
  if (!row) return { primary: '—', secondary: '' };
  if (summary.timeBasis === 'timestamp') {
    return { primary: new Date(row.t).toLocaleString([], { hour12: false }), secondary: 'Timestamp from the file' };
  }
  if (summary.timeBasis === 'recording') {
    return {
      primary: `Recording ${row.ref ?? row.i + 1}`,
      secondary: summary.intervalSeconds ? `≈ ${formatDuration(row.t)} into the test (${summary.intervalSeconds} s between recordings)` : 'Recording number from the file',
    };
  }
  const years = row.t / (365.25 * 86400);
  return {
    primary: years >= 0.5 ? `Year ${years.toFixed(3)}` : formatDuration(row.t),
    secondary: `Day ${Math.floor(row.t / 86400).toLocaleString()} of the record · elapsed time, no calendar date in the file`,
  };
}

export const ORIGIN_LABEL: Record<DatasetSummary['origin'], string> = {
  seed: 'Project dataset',
  import: 'Imported CSV',
};
