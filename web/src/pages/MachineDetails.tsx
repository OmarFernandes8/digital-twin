import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Boxes, FlaskConical, History } from 'lucide-react';
import type { MachineConfig, MachineReading, SensorDefinition } from '@dt/shared';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { MachineViewer } from '../three/MachineViewer';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { PhasePanel } from '../components/ui/PhasePanel';
import { KpiCard } from '../components/live/KpiCard';
import { SensorChart } from '../components/live/SensorChart';
import { BreachList, ThresholdBadge, UpdatedAgo } from '../components/live/StatusBits';
import { formatRange, MODE_META } from '../lib/format';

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

function SensorConfigTable({ machine }: { machine: MachineConfig }) {
  return (
    <div className="panel overflow-hidden">
      <div className="border-b border-ink-600 px-4 py-3">
        <div className="panel-title">Sensor configuration</div>
        <div className="text-xs text-slate-500">Thresholds are configured demonstration limits, not manufacturer limits.</div>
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
                <td className="px-4 py-2.5 text-xs text-slate-400">{thresholdText(s)}</td>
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
  const [tab, setTab] = useState<Tab>('Overview');
  const [windowSec, setWindowSec] = useState(300);
  const reading = useLive((s) => (id ? s.latest[id] : undefined));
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
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs text-accent">{machine.id}</div>
          <h1 className="text-xl font-semibold text-white">{machine.name}</h1>
          <div className="text-sm text-slate-400">{machine.typeLabel} · Area {area?.code} {area?.name}</div>
          <div className="mt-1 text-xs text-slate-500"><UpdatedAgo ts={reading?.ts} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {state && <StatePill state={state.state} />}
          <ThresholdBadge machine={machine} reading={reading} />
          <DataModeBadge mode={mode} long />
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-ink-600 bg-ink-900/60 p-1" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition ${tab === t ? 'bg-accent/15 text-white ring-1 ring-accent/40' : 'text-slate-400 hover:text-white'}`}>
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
                <p className="mt-2 text-[11px] text-slate-500">Compares the latest reading with configured limits. The documented health score is added in Phase 3.</p>
              </div>
              <div className="panel p-4">
                <div className="panel-title">Data source</div>
                <p className="mt-2 text-sm text-slate-300">{MODE_META[mode].description}</p>
                {machine.datasets.map((d) => (
                  <div key={d.name} className="mt-2 rounded-lg border border-ink-600 bg-ink-900/60 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{d.name}</span>
                      <span className="chip shrink-0 border-ink-500 text-slate-400">{d.status === 'planned' ? 'Replay in Phase 3' : 'Imported'}</span>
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
                  className={`rounded-lg px-3 py-1 text-xs ${windowSec === w.seconds ? 'bg-accent/15 text-white ring-1 ring-accent/40' : 'text-slate-400 hover:text-white'}`}>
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
          <PriorAnalysisCard machine={machine} />
          <PhasePanel phase={3} title="Health score and anomaly detection" items={[
            'Documented, machine-specific health score calculation',
            'Rule-based threshold and trend anomaly checks',
            'Isolation Forest integration for the wind turbines',
            'Explanation of why each reading was flagged',
          ]} />
        </div>
      )}
      {tab === 'Agentic AI Analysis' && (
        <PhasePanel phase={4} title="Agentic AI analysis for this machine" items={[
          'Retrieves this machine’s readings, anomalies and trends',
          'Explains the evidence with values, timestamps and thresholds',
          'Lists possible causes, clearly marked as not confirmed',
          'Rule-based feedback labelled as such when no LLM is connected',
        ]} />
      )}
      {tab === 'Maintenance' && (
        <PhasePanel phase={4} title="Maintenance recommendations" items={[
          'Inspection priority from anomaly evidence and severity rules',
          'Suggested actions and generated maintenance reports (PDF)',
          'Linked alerts and maintenance tasks',
        ]} />
      )}
      {tab === 'Historical Data' && (
        <PhasePanel phase={3} title="Historical data and playback" items={[
          machine.datasets.length ? `Replay of: ${machine.datasets.map((d) => d.name).join('; ')}` : 'CSV import for this machine',
          'Play, pause, timeline slider and speed controls',
          'All charts and the 3D view follow one playback timestamp',
          'Original time values preserved and labelled as historical',
        ]} />
      )}
      {tab === 'Machine Controls' && (
        <PhasePanel phase={5} title="Simulated machine controls" items={[
          'Start, Stop, Pause and Restart in simulation mode only',
          'Operator requests with supervisor approval',
          'Every action recorded in the audit history',
          'No commands to physical equipment or PLCs',
        ]} />
      )}

      <p className="text-center text-xs text-slate-600">
        <Link to="/machines" className="hover:text-slate-400">All machines</Link>
      </p>
    </div>
  );
}
