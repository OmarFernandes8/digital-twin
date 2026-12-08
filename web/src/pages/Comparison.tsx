import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, GitCompareArrows, Target } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { can, type DatasetPayload } from '@dt/shared';
import { useRole } from '../store/auth';
import { useLive } from '../store/live';
import { useSite } from '../store/site';
import { RequirePermission } from '../components/ui/RequirePermission';
import { HealthBadge } from '../components/health/HealthBits';
import { ErrorLine, PriorityChip, ScenarioChip } from '../components/maintenance/Bits';
import { StatePill } from '../components/ui/badges';
import { errorText, mx, type CompareResult, type CompareSide } from '../lib/maintenance';
import { datasetApi } from '../lib/datasets';
import { formatTime } from '../lib/sensors';

const COLOR_A = '#d7ff3a';
const COLOR_B = '#fb923c';
const TOOLTIP = { background: '#16191c', border: '1px solid #2a2e33', borderRadius: 10, fontSize: 12 };
const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
const num = (v: number | null, d = 2) => (v === null ? '—' : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(d));

function SideCard({ side, color, attention }: { side: CompareSide; color: string; attention: boolean }) {
  const states = useSite((s) => s.states);
  const st = states[side.id];
  return (
    <div className={`panel space-y-3 p-4 ${attention ? 'ring-1 ring-orange-400/60' : ''}`}>
      <div className="flex items-start gap-3">
        <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
        <div className="min-w-0 flex-1">
          <Link to={`/machines/${side.id}`} className="font-mono text-xs text-accent hover:underline">{side.id}</Link>
          <div className="font-semibold text-white">{side.name}</div>
        </div>
        {attention && <span className="chip border-orange-400/60 bg-orange-400/10 text-orange-200"><Target size={11} /> Inspect first</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {st && <StatePill state={st.state} />}
        <HealthBadge score={side.health?.score} status={side.health?.status} />
        {side.priority && <PriorityChip level={side.priority.level} score={side.priority.score} />}
        <ScenarioChip scenario={st?.scenario ?? (side.scenario as never)} />
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <dt className="text-slate-500">Live anomaly rate (5 min)</dt><dd className="text-right font-mono">{side.health ? pct(side.health.anomalyRate) : '—'}</dd>
        <dt className="text-slate-500">Unresolved alerts</dt><dd className="text-right font-mono">{side.priority ? side.priority.openAlerts.critical + side.priority.openAlerts.warning : 0}</dd>
      </dl>
      <p className="text-sm text-slate-300">{side.headline}</p>
      <div>
        <div className="panel-title mb-1">Recommendations (rule-based)</div>
        <ul className="space-y-1 text-xs text-slate-300">
          {side.recommendations.slice(0, 3).map((r, i) => <li key={i} className="flex gap-2"><PriorityChip level={r.priority} /><span>{r.action}</span></li>)}
        </ul>
      </div>
    </div>
  );
}

/** Live history of one shared sensor for both machines. */
function LiveChart({ a, b, sensorKey, label, unit }: { a: string; b: string; sensorKey: string; label: string; unit: string }) {
  const ha = useLive((s) => s.history[a]);
  const hb = useLive((s) => s.history[b]);
  const data = useMemo(() => {
    const m = new Map<number, { t: number; a?: number | null; b?: number | null }>();
    for (const r of ha ?? []) m.set(new Date(r.ts).getTime(), { t: new Date(r.ts).getTime(), a: r.values[sensorKey] ?? null });
    for (const r of hb ?? []) {
      const t = new Date(r.ts).getTime();
      m.set(t, { ...(m.get(t) ?? { t }), b: r.values[sensorKey] ?? null });
    }
    return [...m.values()].sort((x, y) => x.t - y.t);
  }, [ha, hb, sensorKey]);
  return (
    <div className="panel p-4">
      <div className="text-sm font-medium text-white">{label} · live (SIMULATION)</div>
      <div className="text-[11px] text-slate-500">{unit || 'unit not specified'} · last 15 minutes</div>
      <div className="mt-2 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#23272c" vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={(v: number) => formatTime(new Date(v).toISOString())} stroke="#5f666d" tick={{ fontSize: 10 }} minTickGap={40} />
            <YAxis stroke="#5f666d" tick={{ fontSize: 10 }} width={48} domain={['auto', 'auto']} tickFormatter={(v: number) => num(v)} />
            <Tooltip contentStyle={TOOLTIP} labelFormatter={(v) => formatTime(new Date(Number(v)).toISOString())} formatter={(v) => num(v as number, 3)} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line name={a} dataKey="a" stroke={COLOR_A} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
            <Line name={b} dataKey="b" stroke={COLOR_B} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Recorded datasets on a common axis: position in the record (%), as the files have no shared calendar. */
function RecordedChart({ a, b, sensorKey, label }: { a: CompareSide; b: CompareSide; sensorKey: string; label: string }) {
  const [payloads, setPayloads] = useState<Record<string, DatasetPayload>>({});
  const ids = [a.historical[0]?.datasetId, b.historical[0]?.datasetId].filter(Boolean) as string[];
  useEffect(() => {
    for (const id of ids) if (!payloads[id]) datasetApi.get(id).then((p) => setPayloads((s) => ({ ...s, [id]: p }))).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join()]);
  const data = useMemo(() => {
    const bucket = (id: string | undefined) => {
      const p = id ? payloads[id] : undefined;
      if (!p) return [];
      const n = p.rows.length;
      const out: Array<number | null> = Array(100).fill(null);
      for (let k = 0; k < 100; k++) {
        const vals = p.rows.slice(Math.floor((k * n) / 100), Math.floor(((k + 1) * n) / 100)).map((r) => r.values[sensorKey]).filter((v): v is number => typeof v === 'number');
        out[k] = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
      }
      return out;
    };
    const va = bucket(a.historical[0]?.datasetId);
    const vb = bucket(b.historical[0]?.datasetId);
    return Array.from({ length: 100 }, (_, k) => ({ x: k + 0.5, a: va[k] ?? null, b: vb[k] ?? null }));
  }, [payloads, a, b, sensorKey]);
  if (!ids.length) return null;
  return (
    <div className="panel p-4">
      <div className="text-sm font-medium text-white">{label} · recorded data (HISTORICAL)</div>
      <div className="text-[11px] text-slate-500">Mean per 1% of each record. Records differ in length and have no calendar dates, so the axis is position in the record.</div>
      <div className="mt-2 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#23272c" vertical={false} />
            <XAxis dataKey="x" type="number" domain={[0, 100]} tickFormatter={(v: number) => `${Math.round(v)}%`} stroke="#5f666d" tick={{ fontSize: 10 }} />
            <YAxis stroke="#5f666d" tick={{ fontSize: 10 }} width={48} domain={['auto', 'auto']} tickFormatter={(v: number) => num(v)} />
            <Tooltip contentStyle={TOOLTIP} labelFormatter={(v) => `${Math.round(Number(v))}% of the record`} formatter={(v) => num(v as number, 3)} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Line name={a.id} dataKey="a" stroke={COLOR_A} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
            <Line name={b.id} dataKey="b" stroke={COLOR_B} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Recorded({ side, color }: { side: CompareSide; color: string }) {
  if (!side.historical.length && !side.priorAnalysis) return <p className="text-xs text-slate-500">{side.id}: no recorded dataset or previous analysis.</p>;
  return (
    <div className="space-y-2 text-xs">
      {side.historical.map((h) => (
        <div key={h.datasetId} className="rounded-xl border border-ink-600 bg-ink-900/50 p-3">
          <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: color }} /><span className="font-medium text-white">{h.name}</span></div>
          <div className="mt-1 text-slate-400">{h.readings.toLocaleString()} readings · flagged {pct(h.overallRate)} overall, {pct(h.recentRate)} in the last 15% · health {h.finalHealth ?? '—'}/100 at the end</div>
          <table className="mt-2 w-full">
            <thead className="text-slate-500"><tr><th className="text-left font-normal">Sensor</th><th className="text-right font-normal">Baseline</th><th className="text-right font-normal">Last 15%</th><th className="text-right font-normal">Change</th><th className="text-right font-normal">Flags</th></tr></thead>
            <tbody>
              {h.changes.map((c) => (
                <tr key={c.key} className="border-t border-ink-800">
                  <td className="py-1 text-slate-300">{c.label}</td>
                  <td className="text-right font-mono">{num(c.baselineMean, 3)}</td>
                  <td className="text-right font-mono">{num(c.recentMean, 3)}</td>
                  <td className={`text-right font-mono ${Math.abs(c.changePercent) >= 15 ? 'text-orange-300' : 'text-slate-400'}`}>{c.changePercent >= 0 ? '+' : ''}{c.changePercent.toFixed(0)}%</td>
                  <td className="text-right font-mono text-slate-400">{c.recentFlags}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {side.priorAnalysis && (
        <div className="rounded-xl border border-violet-400/30 bg-violet-400/[0.05] p-3">
          <div className="font-medium text-violet-200">Previous analysis (reported)</div>
          <div className="mt-1 text-slate-300">{side.priorAnalysis.recentAnomalyPercent}% recent anomalies · {side.priorAnalysis.mainEvidence} · priority “{side.priorAnalysis.maintenancePriority}”</div>
          <div className="text-slate-500">{side.priorAnalysis.method}. Different method from this site’s detectors; figures are not directly comparable with the rates above.</div>
        </div>
      )}
    </div>
  );
}

export function Comparison() {
  const machines = useSite((s) => s.machines);
  const [params, setParams] = useSearchParams();
  const a = params.get('a') ?? 'WT-001';
  const b = params.get('b') ?? 'WT-002';
  const [data, setData] = useState<CompareResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [metric, setMetric] = useState<string>('');
  const changedAt = useLive((s) => s.alerts.changedAt);
  const allowed = can(useRole(), 'machine:view-detail');

  useEffect(() => {
    if (!allowed) return;
    if (a === b) { setError('Choose two different machines.'); setData(null); return; }
    setError(null);
    let live = true;
    const load = () => mx.compare(a, b).then((d) => live && setData(d)).catch((e) => live && setError(errorText(e)));
    void load();
    const t = setInterval(load, 15_000);
    return () => { live = false; clearInterval(t); };
  }, [a, b, changedAt, allowed]);

  const comparable = data?.metrics.filter((m) => m.comparable) ?? [];
  const chosen = comparable.find((m) => m.key === metric) ?? comparable.find((m) => /rms/.test(m.key)) ?? comparable[0];
  const set = (k: 'a' | 'b', v: string) => setParams({ a: k === 'a' ? v : a, b: k === 'b' ? v : b });
  const attentionId = data?.attention.machineId;

  return (
    <RequirePermission permission="machine:view-detail">
      <div className="mx-auto max-w-7xl space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-white"><GitCompareArrows size={20} className="text-accent" /> Machine Comparison</h1>
          <p className="text-sm text-slate-400">Compare two machines. Measurements are compared only where both machines have the same sensor and unit.</p>
        </div>
        <div className="panel flex flex-wrap items-center gap-2 p-3">
          <span className="h-3 w-3 rounded-full" style={{ background: COLOR_A }} />
          <select className="input w-auto py-1.5" value={a} onChange={(e) => set('a', e.target.value)} aria-label="First machine">{machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}</select>
          <button className="btn-ghost px-2.5 py-1.5" onClick={() => setParams({ a: b, b: a })} aria-label="Swap machines"><ArrowLeftRight size={15} /></button>
          <span className="h-3 w-3 rounded-full" style={{ background: COLOR_B }} />
          <select className="input w-auto py-1.5" value={b} onChange={(e) => set('b', e.target.value)} aria-label="Second machine">{machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}</select>
          {(a !== 'WT-001' || b !== 'WT-002') && <button className="ml-auto text-xs text-accent hover:underline" onClick={() => setParams({ a: 'WT-001', b: 'WT-002' })}>Compare the two wind turbines</button>}
        </div>
        <ErrorLine error={error} />
        {!data && !error && <div className="text-sm text-slate-500">Loading comparison…</div>}
        {data && (
          <>
            <div className={`panel flex items-start gap-3 p-4 ${attentionId ? 'border-orange-400/40' : ''}`} role="status">
              <Target size={18} className={attentionId ? 'mt-0.5 text-orange-300' : 'mt-0.5 text-slate-500'} />
              <div className="text-sm">
                <div className="font-medium text-white">{data.attention.text}</div>
                {data.attention.reasons.length > 0 && <ul className="mt-1 text-xs text-slate-400">{data.attention.reasons.map((r) => <li key={r}>• {r}</li>)}</ul>}
              </div>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <SideCard side={data.a} color={COLOR_A} attention={attentionId === data.a.id} />
              <SideCard side={data.b} color={COLOR_B} attention={attentionId === data.b.id} />
            </div>

            <div className="panel overflow-x-auto">
              <div className="panel-title px-4 pt-4">Latest readings (SIMULATION)</div>
              <table className="mt-2 w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-slate-500"><tr className="border-b border-ink-700"><th className="px-4 py-2">Measurement</th><th className="px-4 py-2 text-right">{data.a.id}</th><th className="px-4 py-2 text-right">{data.b.id}</th><th className="px-4 py-2">Comparison</th></tr></thead>
                <tbody>
                  {data.metrics.map((m) => (
                    <tr key={m.key} className="border-b border-ink-800 last:border-0">
                      <td className="px-4 py-2">{m.label} <span className="text-xs text-slate-500">{m.unit}</span></td>
                      <td className="px-4 py-2 text-right font-mono">{num(m.a)}</td>
                      <td className="px-4 py-2 text-right font-mono">{num(m.b)}</td>
                      <td className="px-4 py-2 text-xs">
                        {m.comparable ? <span className="chip border-ok/40 text-green-300">Comparable</span> : <span className="chip border-ink-500 text-slate-400">Not compared</span>}
                        {m.note && <span className="ml-2 text-slate-500">{m.note}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {chosen && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  Trend of
                  <select className="input w-auto py-1 text-xs" value={chosen.key} onChange={(e) => setMetric(e.target.value)} aria-label="Measurement to chart">
                    {comparable.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </select>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <LiveChart a={data.a.id} b={data.b.id} sensorKey={chosen.key} label={chosen.label} unit={chosen.unit} />
                  <RecordedChart a={data.a} b={data.b} sensorKey={chosen.key} label={chosen.label} />
                </div>
              </div>
            )}

            <div className="panel space-y-3 p-4">
              <div className="panel-title">Recorded data and previous analysis</div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Recorded side={data.a} color={COLOR_A} />
                <Recorded side={data.b} color={COLOR_B} />
              </div>
            </div>
            <ul className="space-y-1 text-xs text-slate-500">{data.notes.map((n) => <li key={n}>• {n}</li>)}</ul>
          </>
        )}
      </div>
    </RequirePermission>
  );
}
