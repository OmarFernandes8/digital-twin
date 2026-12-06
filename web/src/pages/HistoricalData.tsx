import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Database, FileUp, Lock, PlayCircle, Trash2 } from 'lucide-react';
import { can, type DatasetSummary } from '@dt/shared';
import { useSite } from '../store/site';
import { useRole } from '../store/auth';
import { datasetApi, ORIGIN_LABEL } from '../lib/datasets';
import { DatasetReplay } from '../components/replay/DatasetReplay';
import { ImportWizard } from '../components/replay/ImportWizard';

export function HistoricalData() {
  const role = useRole();
  const machines = useSite((s) => s.machines);
  const [list, setList] = useState<DatasetSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const canImport = can(role, 'data:import');

  const refresh = useCallback(() => {
    datasetApi.list().then(setList, (e: Error) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);

  const remove = async (d: DatasetSummary) => {
    if (!window.confirm(`Delete the imported dataset "${d.name}"? Its analysis results are deleted too.`)) return;
    try {
      await datasetApi.remove(d.id);
      refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Historical data</h1>
          <p className="max-w-2xl text-sm text-slate-400">
            Recorded datasets attached to machines. Open one to replay it with its health score and anomaly flags. Replays run in your
            browser only: they do not change the stored data or what other visitors see.
          </p>
        </div>
        {canImport ? (
          <button className="btn-primary" onClick={() => setImporting(true)} disabled={importing}><FileUp size={15} /> Import CSV</button>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-slate-500"><Lock size={13} /> Engineers and administrators can import CSV files</span>
        )}
      </div>

      {importing && <ImportWizard onClose={() => setImporting(false)} onImported={refresh} />}
      {error && <div className="rounded-lg border border-crit/50 bg-crit/10 p-3 text-sm text-red-200">{error}</div>}

      <div className="panel overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-ink-600 text-xs text-slate-400">
            <tr>
              <th className="px-4 py-2.5 font-medium">Dataset</th>
              <th className="px-4 py-2.5 font-medium">Machine</th>
              <th className="px-4 py-2.5 font-medium">Source</th>
              <th className="px-4 py-2.5 text-right font-medium">Readings</th>
              <th className="px-4 py-2.5 font-medium">Time</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {!list && !error && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">Loading…</td></tr>}
            {list?.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400">No datasets yet.</td></tr>}
            {list?.map((d) => {
              const m = machines.find((x) => x.id === d.machineId);
              return (
                <tr key={d.id} className="border-t border-ink-700">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 font-medium text-white"><Database size={14} className="text-blue-300" /> {d.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{d.sourceFile}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/machines/${d.machineId}`} className="font-mono text-xs text-accent hover:underline">{d.machineId}</Link>
                    <div className="text-xs text-slate-400">{m?.name}</div>
                  </td>
                  <td className="px-4 py-3"><span className="chip border-ink-500 text-slate-300">{ORIGIN_LABEL[d.origin]}</span></td>
                  <td className="px-4 py-3 text-right font-mono">{d.rowCount.toLocaleString()}</td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {d.timeBasis === 'timestamp' ? 'Timestamps' : d.timeBasis === 'recording' ? `Recording numbers${d.intervalSeconds ? `, ${d.intervalSeconds} s apart` : ''}` : 'Elapsed time'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <Link to={`/data/${d.id}`} className="btn-primary py-1.5 text-xs"><PlayCircle size={14} /> Replay</Link>
                      {canImport && d.origin === 'import' && (
                        <button className="btn-ghost py-1.5 text-xs" onClick={() => void remove(d)} aria-label={`Delete ${d.name}`}><Trash2 size={14} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ReplayPage() {
  const { id } = useParams();
  const machines = useSite((s) => s.machines);
  const [summary, setSummary] = useState<DatasetSummary | null | undefined>(undefined);
  useEffect(() => {
    datasetApi.list().then((l) => setSummary(l.find((d) => d.id === id) ?? null), () => setSummary(null));
  }, [id]);
  const machine = summary ? machines.find((m) => m.id === summary.machineId) : undefined;

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/data" className="btn-ghost py-1.5"><ArrowLeft size={15} /> All datasets</Link>
        {machine && <Link to={`/machines/${machine.id}`} className="btn-ghost py-1.5">{machine.id} dashboard</Link>}
      </div>
      {summary === null && <div className="panel p-6 text-sm text-slate-400">Dataset not found.</div>}
      {summary && machine && (
        <>
          <div>
            <div className="font-mono text-xs text-accent">{machine.id} · {machine.name}</div>
            <h1 className="text-xl font-semibold text-white">{summary.name}</h1>
          </div>
          <DatasetReplay datasetId={summary.id} machine={machine} />
        </>
      )}
      {summary === undefined && <div className="panel p-6 text-sm text-slate-400">Loading…</div>}
    </div>
  );
}
