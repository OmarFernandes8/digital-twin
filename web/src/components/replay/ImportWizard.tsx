import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FileUp, Loader2, X } from 'lucide-react';
import { unitOptions, type CsvPreview, type ImportReport, type MachineConfig } from '@dt/shared';
import { useSite } from '../../store/site';
import { datasetApi, type ImportPayload } from '../../lib/datasets';
import { ApiError } from '../../lib/api';

const MAX_BYTES = 8 * 1024 * 1024;
type Basis = ImportPayload['time']['basis'];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Suggests a column for a sensor by name; the user confirms every mapping. */
function guessColumn(machine: MachineConfig, key: string, preview: CsvPreview): string {
  const s = machine.sensors.find((x) => x.key === key)!;
  const candidates = [norm(s.key), norm(s.label)];
  const numeric = preview.columns.filter((c) => c.numeric > 0);
  return numeric.find((c) => candidates.includes(norm(c.name)))?.name
    ?? numeric.find((c) => candidates.some((k) => norm(c.name).includes(k) || (norm(c.name).length > 2 && k.includes(norm(c.name)))))?.name
    ?? '';
}

function guessTime(preview: CsvPreview): { column: string | null; basis: Basis } {
  const col = preview.columns.find((c) => /time|date|timestamp|recording|elapsed/i.test(c.name));
  if (!col) return { column: null, basis: 'recording' };
  if (/recording|index|sample/i.test(col.name)) return { column: col.name, basis: 'recording' };
  if (col.numeric === 0 && col.sample.some((v) => /\d{4}-\d{2}-\d{2}|\d+\/\d+\/\d+/.test(v))) return { column: col.name, basis: 'timestamp' };
  return { column: col.name, basis: 'elapsed_seconds' };
}

export function ImportWizard({ onClose, onImported }: { onClose: () => void; onImported: () => void }) {
  const machines = useSite((s) => s.machines);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; details: string[] } | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [machineId, setMachineId] = useState('');
  const [name, setName] = useState('');
  const [time, setTime] = useState<ImportPayload['time']>({ column: null, basis: 'recording', elapsedUnit: 'seconds', intervalSeconds: null });
  const [mapping, setMapping] = useState<Record<string, { column: string; unit: string }>>({});
  const [missing, setMissing] = useState<ImportPayload['missing']>('skip_row');
  const [flagColumn, setFlagColumn] = useState<string>('');
  const [report, setReport] = useState<ImportReport | null>(null);
  const machine = machines.find((m) => m.id === machineId);

  const fail = (e: unknown) => {
    const details = e instanceof ApiError ? e.details : [];
    setError({ message: (e as Error).message, details });
  };

  const chooseMachine = (id: string, p = preview) => {
    setMachineId(id);
    const m = machines.find((x) => x.id === id);
    if (!m || !p) return;
    setMapping(Object.fromEntries(m.sensors.map((s) => [s.key, { column: guessColumn(m, s.key, p), unit: s.unit }])));
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (f.size > MAX_BYTES) {
      setError({ message: 'The file is larger than 8 MB.', details: [] });
      return;
    }
    setBusy(true);
    try {
      const text = await f.text();
      const p = await datasetApi.preview(text);
      setFile({ name: f.name, text });
      setPreview(p);
      setName(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
      setTime((t) => ({ ...t, ...guessTime(p) }));
      if (machineId) chooseMachine(machineId, p);
      setStep(2);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const mapped = useMemo(() => Object.entries(mapping).filter(([, m]) => m.column), [mapping]);
  const timeColumnNeeded = time.basis !== 'recording';
  const canSubmit = !!machine && !!file && name.trim().length >= 3 && mapped.length > 0 && (!timeColumnNeeded || !!time.column);

  const submit = async () => {
    if (!machine || !file) return;
    setBusy(true);
    setError(null);
    try {
      const r = await datasetApi.import({
        machineId: machine.id,
        name: name.trim(),
        sourceFile: file.name,
        csv: file.text,
        time,
        mapping: mapped.map(([sensorKey, m]) => ({ sensorKey, column: m.column, unit: m.unit })),
        missing,
        modelFlagColumn: flagColumn || null,
      });
      setReport(r);
      setStep(3);
      onImported();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const columns = preview?.header ?? [];

  return (
    <div className="panel space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="panel-title">Import historical CSV · step {step} of 3</div>
          <p className="mt-1 text-sm text-slate-400">
            Imported files are stored as historical datasets and replayed as recorded data. They never replace the live or simulated stream.
          </p>
        </div>
        <button className="rounded-lg p-1 text-slate-400 hover:bg-ink-700 hover:text-white" onClick={onClose} aria-label="Close import"><X size={16} /></button>
      </div>

      {error && (
        <div className="rounded-lg border border-crit/50 bg-crit/10 p-3 text-sm text-red-200" role="alert">
          <div className="flex items-center gap-2 font-medium"><AlertTriangle size={15} /> {error.message}</div>
          {error.details.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs">{error.details.map((d) => <li key={d}>{d}</li>)}</ul>}
        </div>
      )}

      {step === 1 && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-ink-500 bg-ink-900/60 p-8 text-center text-sm text-slate-300 hover:border-accent/60">
          {busy ? <Loader2 className="animate-spin text-accent" /> : <FileUp className="text-accent" />}
          <span>Choose a CSV file (comma, semicolon or tab separated, up to 8 MB)</span>
          <span className="text-xs text-slate-500">The first row must contain column names.</span>
          <input type="file" accept=".csv,.txt,.tsv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
      )}

      {step === 2 && preview && (
        <div className="space-y-5">
          <div className="text-sm text-slate-300">
            <span className="font-medium text-white">{file?.name}</span> · {preview.rowCount.toLocaleString()} rows · {preview.columns.length} columns · delimiter “{preview.delimiter}”
            <button className="ml-3 text-xs text-accent hover:underline" onClick={() => setStep(1)}>Choose another file</button>
          </div>
          <div className="max-h-56 overflow-auto rounded-lg border border-ink-600">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-ink-800 text-slate-400">
                <tr>{preview.columns.map((c) => (
                  <th key={c.name} className="whitespace-nowrap px-2 py-1.5 font-medium">
                    {c.name}
                    <div className="font-normal text-[10px] text-slate-500">
                      {c.numeric ? `${c.numeric} numeric` : 'text'}{c.missing ? ` · ${c.missing} empty` : ''}{c.min !== null ? ` · ${c.min}…${c.max}` : ''}
                    </div>
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {preview.sample.map((r, i) => (
                  <tr key={i} className="border-t border-ink-700">{preview.header.map((_, c) => <td key={c} className="whitespace-nowrap px-2 py-1 font-mono text-slate-300">{r[c]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm">
              <span className="text-slate-400">Machine</span>
              <select className="input mt-1" value={machineId} onChange={(e) => chooseMachine(e.target.value)}>
                <option value="">Choose the machine this data belongs to…</option>
                {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-400">Dataset name</span>
              <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </label>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-white">Time</legend>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block text-sm">
                <span className="text-slate-400">The time column holds</span>
                <select className="input mt-1" value={time.basis} onChange={(e) => setTime({ ...time, basis: e.target.value as Basis })}>
                  <option value="timestamp">Dates and times</option>
                  <option value="elapsed_seconds">Elapsed time (numbers)</option>
                  <option value="recording">Recording or sample numbers</option>
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-slate-400">Time column</span>
                <select className="input mt-1" value={time.column ?? ''} onChange={(e) => setTime({ ...time, column: e.target.value || null })}>
                  <option value="">{time.basis === 'recording' ? 'None: use row order' : 'Choose…'}</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              {time.basis === 'elapsed_seconds' && (
                <label className="block text-sm">
                  <span className="text-slate-400">Elapsed time unit</span>
                  <select className="input mt-1" value={time.elapsedUnit} onChange={(e) => setTime({ ...time, elapsedUnit: e.target.value as ImportPayload['time']['elapsedUnit'] })}>
                    {['seconds', 'minutes', 'hours', 'days', 'years'].map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </label>
              )}
              {time.basis === 'recording' && (
                <label className="block text-sm">
                  <span className="text-slate-400">Seconds between recordings (if known)</span>
                  <input type="number" min={0} step="any" className="input mt-1" value={time.intervalSeconds ?? ''}
                    onChange={(e) => setTime({ ...time, intervalSeconds: e.target.value ? Number(e.target.value) : null })} />
                </label>
              )}
            </div>
            <p className="text-xs text-slate-500">Original time values are kept. Elapsed time and recording numbers are never turned into invented calendar dates.</p>
          </fieldset>

          {machine && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-white">Sensor mapping for {machine.id}</legend>
              <p className="text-xs text-slate-500">Suggested columns are matched by name: check each one. Leave a sensor unmapped if the file has no column for it.</p>
              <div className="overflow-x-auto rounded-lg border border-ink-600">
                <table className="w-full text-left text-sm">
                  <thead className="bg-ink-800 text-xs text-slate-400">
                    <tr><th className="px-3 py-2">Sensor</th><th className="px-3 py-2">Column in the file</th><th className="px-3 py-2">Unit in the file</th></tr>
                  </thead>
                  <tbody>
                    {machine.sensors.map((s) => {
                      const m = mapping[s.key] ?? { column: '', unit: s.unit };
                      return (
                        <tr key={s.key} className="border-t border-ink-700">
                          <td className="px-3 py-1.5"><div className="text-white">{s.label}</div><div className="text-[11px] text-slate-500">stored in {s.unit || 'no unit'}</div></td>
                          <td className="px-3 py-1.5">
                            <select className="input py-1 text-xs" value={m.column} onChange={(e) => setMapping({ ...mapping, [s.key]: { ...m, column: e.target.value } })}>
                              <option value="">Not imported</option>
                              {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </td>
                          <td className="px-3 py-1.5">
                            <select className="input py-1 text-xs" value={m.unit} disabled={!m.column} onChange={(e) => setMapping({ ...mapping, [s.key]: { ...m, unit: e.target.value } })}>
                              {unitOptions(s.unit).map((u) => <option key={u} value={u}>{u || 'no unit'}{u !== s.unit ? ' (converted)' : ''}</option>)}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </fieldset>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="text-slate-400">Rows with missing values</span>
              <select className="input mt-1" value={missing} onChange={(e) => setMissing(e.target.value as ImportPayload['missing'])}>
                <option value="skip_row">Skip the row</option>
                <option value="leave_empty">Keep the row, leave the value empty</option>
                <option value="interpolate">Fill linearly between neighbouring readings</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-slate-400">Anomaly flag from another model (optional)</span>
              <select className="input mt-1" value={flagColumn} onChange={(e) => setFlagColumn(e.target.value)}>
                <option value="">None</option>
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <span className="mt-1 block text-[11px] text-slate-500">e.g. an Isolation Forest output, where 1 or −1 marks an anomaly. Shown as an external flag.</span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn-primary" disabled={!canSubmit || busy} onClick={() => void submit()}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <FileUp size={15} />} Validate and import
            </button>
          </div>
        </div>
      )}

      {step === 3 && report && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-2 text-ok"><CheckCircle2 size={18} /> Imported {report.rowsImported.toLocaleString()} of {report.rowsRead.toLocaleString()} rows</div>
          <dl className="grid max-w-md grid-cols-2 gap-y-1 text-xs">
            <dt className="text-slate-500">Dropped: invalid time</dt><dd className="text-right font-mono">{report.dropped.invalidTime}</dd>
            <dt className="text-slate-500">Dropped: duplicate time</dt><dd className="text-right font-mono">{report.dropped.duplicateTime}</dd>
            <dt className="text-slate-500">Dropped: missing values</dt><dd className="text-right font-mono">{report.dropped.missingValues}</dd>
            <dt className="text-slate-500">Non-numeric cells (treated as missing)</dt><dd className="text-right font-mono">{report.nonNumericCells}</dd>
            <dt className="text-slate-500">Values interpolated</dt><dd className="text-right font-mono">{report.filledByInterpolation}</dd>
            <dt className="text-slate-500">Values left empty</dt><dd className="text-right font-mono">{report.leftEmpty}</dd>
          </dl>
          {report.conversions.length > 0 && <p className="text-xs text-slate-400">Converted: {report.conversions.join('; ')}</p>}
          {report.warnings.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-amber-200">{report.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          )}
          <div className="flex gap-2">
            <Link to={`/data/${report.datasetId}`} className="btn-primary">Open replay</Link>
            <button className="btn-ghost" onClick={onClose}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
