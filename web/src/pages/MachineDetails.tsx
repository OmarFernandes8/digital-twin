import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Boxes, FlaskConical, History } from 'lucide-react';
import type { DatasetSummary, LiveHealth, MachineConfig, MachineReading, SensorDefinition } from '@dt/shared';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { MachineViewer } from '../three/MachineViewer';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { KpiCard } from '../components/live/KpiCard';
import { SensorChart } from '../components/live/SensorChart';
import { BreachList, ThresholdBadge, UpdatedAgo } from '../components/live/StatusBits';
import { formatRange, MODE_META } from '../lib/format';
import { api } from '../lib/api';
import { datasetApi } from '../lib/datasets';
import { FindingList, HealthBadge, HealthCard } from '../components/health/HealthBits';
import { MachineAiPanel, MachineMaintenancePanel } from '../components/maintenance/MachinePanels';
import { ScenarioChip } from '../components/maintenance/Bits';
import { DatasetReplay } from '../components/replay/DatasetReplay';
import { overrideFor, useLimits } from '../store/limits';
import { MachineControlPanel } from '../components/controls/Controls';

type LiveEvent = { machineId: string; ts: string; finding: LiveHealth['findings'][number] };

/** Live health from the server plus a running list of flags on this machine's simulated readings. */
function LiveHealthPanel({ machine }: { machine: MachineConfig }) {
  const health = useLive((s) => s.health[machine.id]);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  useEffect(() => {
    let alive = true;
    setEvents([]);
    api<LiveEvent[]>('/anomalies/live?limit=300').then((l) => alive && setEvents(l.filter((e) => e.machineId === machine.id).slice(0, 30)), () => undefined);
    const unsub = useLive.subscribe((s, prev) => {
      const h = s.health[machine.id];
      if (!h || h === prev.health[machine.id] || !h.findings.length || h.ts === prev.health[machine.id]?.ts) return;
      setEvents((list) => [...h.findings.map((finding) => ({ machineId: machine.id, ts: h.ts!, finding })), ...list].slice(0, 30));
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [machine.id]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <HealthCard
        title="Current health (simulated stream)"
        machine={machine}
        score={health?.score ?? null}
        status={health?.status ?? 'unavailable'}
        anomalyRate={health?.anomalyRate ?? 0}
        rateLabel="of the last 5 minutes of readings flagged"
        components={health?.components ?? []}
        findings={health?.findings ?? []}
        footer={<p className="text-[11px] text-slate-500">Computed on the server for each simulated reading against the catalogue baselines. It describes the simulation, not a physical machine.</p>}
      />
      <div className="panel space-y-3 p-4">
        <div className="panel-title">Recent anomaly flags (simulated stream)</div>
        {events.length ? (
          <ul className="max-h-[460px] space-y-2 overflow-y-auto pr-1">
            {events.map((e, i) => (
              <li key={`${e.ts}-${i}`}>
                <div className="mb-0.5 font-mono text-[10px] text-slate-500">{new Date(e.ts).toLocaleTimeString([], { hour12: false })}</div>
                <FindingList findings={[e.finding]} machine={machine} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No readings flagged in the recent stream. Flags appear here when a reading crosses a limit, moves far from its baseline or trends away from it.</p>
        )}
        <p className="text-[11px] text-slate-500">An anomaly flag means a reading looks unusual. It is not a confirmed fault.</p>
      </div>
    </div>
  );
}

function MachineHistory({ machine }: { machine: MachineConfig }) {
  const [list, setList] = useState<DatasetSummary[] | null>(null);
  const [selected, setSelected] = useState<string>('');
  useEffect(() => {
    setList(null);
    datasetApi.list(machine.id).then((l) => {
      setList(l);
      setSelected(l[0]?.id ?? '');
    }, () => setList([]));
  }, [machine.id]);
  if (!list) return <div className="panel p-6 text-sm text-slate-400">Loading datasets…</div>;
  if (!list.length) {
    return (
      <div className="panel p-6 text-sm text-slate-400">
        No historical dataset is attached to {machine.id}. Its dashboard shows the simulated stream only.{' '}
        <Link to="/data" className="text-accent hover:underline">Import a CSV</Link> (engineers and administrators) to replay recorded data here.
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {list.length > 1 && (
        <label className="flex items-center gap-2 text-sm text-slate-400">
          Dataset
          <select className="input w-auto py-1.5" value={selected} onChange={(e) => setSelected(e.target.value)}>
            {list.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.rowCount.toLocaleString()} readings)</option>)}
          </select>
        </label>
      )}
      {selected && <DatasetReplay datasetId={selected} machine={machine} />}
    </div>
  );
}

const TABS = [
  'Overview',
  'Sensors & KPIs',
  'Health & Anomalies',
  'Agentic AI Analysis',
  'Maintenance',
  'Historical Data',
  'Machine Controls',
] as const;
type Tab = (typeof TABS)[number];

const WINDOWS = [
  { label: '2 min', seconds: 120 },
  { label: '5 min', seconds: 300 },
  { label: '15 min', seconds: 900 },
];

const EMPTY: MachineReading[] = [];

function thresholdText(s: SensorDefinition): string {
  const t = s.thresholds;
  if (!t) return 'Not configured';
  const u = s.unit ? ` ${s.unit}` : '';
  const parts: string[] = [];
  if (t.warnLow !== undefined || t.warnHigh !== undefined)
    parts.push(`Warn ${[t.warnLow !== undefined ? `< ${t.warnLow}` : '', t.warnHigh !== undefined ? `> ${t.warnHigh}` : ''].filter(Boolean).join(' or ')}${u}`);
  if (t.critLow !== undefined || t.critHigh !== undefined)
    parts.push(`Critical ${[t.critLow !== undefined ? `< ${t.critLow}` : '', t.critHigh !== undefined ? `> ${t.critHigh}` : ''].filter(Boolean).join(' or ')}${u}`);
  return parts.join(' · ');
}

function ExpertNote({ machineId, sensorKey }: { machineId: string; sensorKey: string }) {
  const o = useLimits((st) => overrideFor(st.overrides, machineId, sensorKey));
  if (!o) return null;
  return (
    <div className="mt-1 text-[11px] text-accent" title={o.reason}>
      Set by an expert ({o.updatedBy ?? 'administrator'}): {o.reason}
    </div>
  );
}

function SensorConfigTable({ machine }: { machine: MachineConfig }) {
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-ink-600 px-4 py-3">
        <div className="panel-title">Sensor configuration</div>
        <div className="text-xs text-slate-500">
          Thresholds are configured demonstration limits, not manufacturer limits, unless marked as set by an expert.
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink-900/60 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Measurement</th>
              <th className="px-4 py-2 font-medium">Unit</th>
              <th className="px-4 py-2 font-medium">Normal range</th>
              <th className="px-4 py-2 font-medium">Alarm thresholds</th>
              <th className="px-4 py-2 font-medium">Simulation basis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {machine.sensors.map((s) => (
              <tr key={s.key} className="align-top hover:bg-ink-800/50">
                <td className="px-4 py-2.5 text-white">{s.label}</td>
                <td className="px-4 py-2.5 font-mono text-slate-300">
                  {s.unit || '—'}
                  {s.unitNote && <div className="mt-0.5 font-sans text-[10px] text-warn/80">{s.unitNote}</div>}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-300">{formatRange(s.normalMin, s.normalMax, s.unit, s.decimals)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-400">
                  {thresholdText(s)}
                  <ExpertNote machineId={machine.id} sensorKey={s.key} />
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{s.dependsOn?.basis ?? 'Random variation around the nominal value'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PriorAnalysisCard({ machine }: { machine: MachineConfig }) {
  const p = machine.priorAnalysis;
  if (!p) return null;
  return (
    <div className="panel p-4">
      <div className="flex items-center gap-2">
        <History size={15} className="text-blue-300" />
        <div className="panel-title">Previous analysis (reported)</div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-slate-500">Recent anomalies</dt><dd className="text-right font-mono text-white">{p.recentAnomalyPercent.toFixed(2)}%</dd>
        <dt className="text-slate-500">Main evidence</dt><dd className="text-right text-slate-200">{p.mainEvidence}</dd>
        <dt className="text-slate-500">Priority</dt><dd className="text-right text-slate-200">{p.maintenancePriority}</dd>
        <dt className="text-slate-500">Method</dt><dd className="text-right text-slate-300">{p.method}</dd>
      </dl>
      <p className="mt-3 text-[11px] text-slate-500">{p.source} Historical analysis result, not a confirmed failure.</p>
    </div>
  );
}

export function MachineDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { machines, states, areas, select } = useSite();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(params.get('tab') === 'controls' ? 'Machine Controls' : 'Overview');
  const [windowSec, setWindowSec] = useState(300);
  const reading = useLive((s) => (id ? s.latest[id] : undefined));
  const liveHealth = useLive((s) => (id ? s.health[id] : undefined));
  const history = useLive((s) => (id ? s.history[id] : undefined)) ?? EMPTY;
  const tickMs = useLive((s) => s.tickMs);
  const windowed = useMemo(() => history.slice(-Math.ceil((windowSec * 1000) / tickMs)), [history, windowSec, tickMs]);

  if (!machines.length) return <div className="text-sm text-slate-400">Loading machine…</div>;
  const machine = machines.find((m) => m.id === id);
  if (!machine) return <Navigate to="/machines" replace />;
  const state = states[machine.id];
  const area = areas.find((a) => a.id === machine.areaId);
  const mode = reading?.mode ?? state?.dataMode ?? 'SIMULATION';

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost py-1.5" onClick={() => { select(machine.id); navigate('/'); }}>
          <ArrowLeft size={15} /> Back to site
        </button>
        <select className="input w-auto py-1.5" value={machine.id} onChange={(e) => navigate(`/machines/${e.target.value}`)} aria-label="Switch machine">
          {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
        </select>
      </div>

      <div className="panel flex flex-wrap items-center gap-4 p-5">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-accent/40 bg-accent/10 text-accent">
          {machine.type === 'bearing_rig' ? <FlaskConical size={22} /> : <Boxes size={22} />}
        </div>
        <div className="min-w-[16rem] flex-1">
          <div className="font-mono text-xs text-accent">{machine.id}</div>
          <h1 className="text-xl font-semibold text-white">{machine.name}</h1>
          <div className="text-sm text-slate-400">{machine.typeLabel} · Area {area?.code} {area?.name}</div>
          <div className="mt-1 text-xs text-slate-500"><UpdatedAgo ts={reading?.ts} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {state && <StatePill state={state.state} />}
          <HealthBadge score={liveHealth?.score} status={liveHealth?.status} />
          <ScenarioChip scenario={state?.scenario} />
          <ThresholdBadge machine={machine} reading={reading} />
          <DataModeBadge mode={mode} long />
        </div>
      </div>

      <div className="flex gap-6 overflow-x-auto border-b border-ink-600" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`whitespace-nowrap py-2.5 font-display text-[15px] font-semibold uppercase tracking-[0.08em] transition ${tab === t ? 'text-white shadow-[inset_0_-3px_0_var(--color-accent)]' : 'text-slate-400 hover:text-white'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'Overview' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {machine.sensors.map((s) => (
              <KpiCard key={s.key} sensor={s} reading={reading} history={history} />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-5">
            <div className="panel h-[400px] overflow-hidden lg:col-span-3">
              <MachineViewer machine={machine} state={state} />
            </div>
            <div className="space-y-4 lg:col-span-2">
              <div className="panel p-4">
                <div className="panel-title">Machine information</div>
                <p className="mt-2 text-sm text-slate-300">{machine.description}</p>
                <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
                  <dt className="text-slate-500">Rated speed</dt><dd className="text-right font-mono">{machine.nominalRpm.toLocaleString()} rpm</dd>
                  <dt className="text-slate-500">Animated speed</dt><dd className="text-right font-mono">{state ? Math.round(state.rpm).toLocaleString() : '—'} rpm</dd>
                  {machine.conditions?.map((c) => (
                    <div key={c.label} className="col-span-2 grid grid-cols-2">
                      <dt className="text-slate-500">{c.label}</dt><dd className="text-right text-xs text-slate-300">{c.value}</dd>
                    </div>
                  ))}
                </dl>
                {state?.note && <p className="mt-3 rounded-lg border border-ink-600 bg-ink-900/60 p-2 text-xs text-slate-400">{state.note}</p>}
              </div>
              <div className="panel p-4">
                <div className="panel-title">Threshold check</div>
                <div className="mt-2"><BreachList machine={machine} reading={reading} /></div>
                <p className="mt-2 text-[11px] text-slate-500">Compares the latest reading with configured limits. See Health &amp; Anomalies for the health score and its breakdown.</p>
              </div>
              <div className="panel p-4">
                <div className="panel-title">Data source</div>
                <p className="mt-2 text-sm text-slate-300">{MODE_META[mode].description}</p>
                {machine.datasets.map((d) => (
                  <div key={d.name} className="mt-2 rounded-lg border border-ink-600 bg-ink-900/60 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{d.name}</span>
                      <button className="chip shrink-0 border-electric/50 text-blue-300 hover:bg-electric/10" onClick={() => setTab('Historical Data')}>Replay</button>
                    </div>
                    <p className="mt-1 text-slate-400">{d.description}</p>
                    {d.readings && <p className="mt-1 font-mono text-slate-500">{d.readings.toLocaleString()} records</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <PriorAnalysisCard machine={machine} />
        </div>
      )}

      {tab === 'Sensors & KPIs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-400">
              New reading every {tickMs / 1000}s · <DataModeBadge mode={mode} /> · <UpdatedAgo ts={reading?.ts} />
            </div>
            <div className="flex gap-1 rounded-xl border border-ink-600 bg-ink-900/60 p-1" role="group" aria-label="Chart time window">
              {WINDOWS.map((w) => (
                <button key={w.seconds} onClick={() => setWindowSec(w.seconds)} aria-pressed={windowSec === w.seconds}
                  className={`rounded-lg px-3 py-1 text-xs ${windowSec === w.seconds ? 'bg-accent text-ink-950 font-semibold' : 'text-slate-400 hover:text-white'}`}>
                  {w.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {machine.sensors.map((s) => <KpiCard key={s.key} sensor={s} reading={reading} history={history} compact />)}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {machine.sensors.map((s) => <SensorChart key={s.key} sensor={s} history={windowed} />)}
          </div>
          <SensorConfigTable machine={machine} />
        </div>
      )}

      {tab === 'Health & Anomalies' && (
        <div className="space-y-4">
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <div className="panel-title">Current threshold check</div>
              <ThresholdBadge machine={machine} reading={reading} />
            </div>
            <div className="mt-3"><BreachList machine={machine} reading={reading} /></div>
          </div>
          <LiveHealthPanel machine={machine} />
          <PriorAnalysisCard machine={machine} />
          {machine.datasets.length > 0 && (
            <div className="panel p-4 text-sm text-slate-300">
              Recorded data for this machine can be replayed with its health score and flags in{' '}
              <button className="text-accent hover:underline" onClick={() => setTab('Historical Data')}>Historical Data</button>.
            </div>
          )}
        </div>
      )}
      {tab === 'Agentic AI Analysis' && <MachineAiPanel machine={machine} />}
      {tab === 'Maintenance' && <MachineMaintenancePanel machine={machine} />}
      {tab === 'Historical Data' && <MachineHistory machine={machine} />}
      {tab === 'Machine Controls' && <MachineControlPanel machine={machine} />}

      <p className="text-center text-xs text-slate-600">
        <Link to="/machines" className="hover:text-slate-400">All machines</Link>
      </p>
    </div>
  );
}
