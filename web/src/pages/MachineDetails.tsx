import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Boxes } from 'lucide-react';
import type { MachineConfig, SensorDefinition } from '@dt/shared';
import { useSite } from '../store/site';
import { MachineViewer } from '../three/MachineViewer';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { PhasePanel } from '../components/ui/PhasePanel';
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

function SensorsTable({ machine }: { machine: MachineConfig }) {
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between border-b border-ink-600 px-4 py-3">
        <div>
          <div className="panel-title">Sensor configuration</div>
          <div className="text-xs text-slate-500">Configured demonstration thresholds, not manufacturer limits. Live values start streaming in Phase 2.</div>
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
              <th className="px-4 py-2 font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-700">
            {machine.sensors.map((s) => (
              <tr key={s.key} className="hover:bg-ink-800/50">
                <td className="px-4 py-2.5 text-white">{s.label}</td>
                <td className="px-4 py-2.5 font-mono text-slate-300">
                  {s.unit || '—'}
                  {s.unitToConfirm && <span className="ml-2 rounded bg-warn/10 px-1.5 py-0.5 font-sans text-[10px] text-warn">confirm with dataset</span>}
                </td>
                <td className="px-4 py-2.5 font-mono text-slate-300">{formatRange(s.normalMin, s.normalMax, s.unit, s.decimals)}</td>
                <td className="px-4 py-2.5 text-xs text-slate-400">{thresholdText(s)}</td>
                <td className="px-4 py-2.5"><DataModeBadge mode={s.source ?? 'SIMULATION'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MachineDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { machines, states, areas, select } = useSite();
  const [tab, setTab] = useState<Tab>('Overview');

  if (!machines.length) return <div className="text-sm text-slate-400">Loading machine…</div>;
  const machine = machines.find((m) => m.id === id);
  if (!machine) return <Navigate to="/machines" replace />;
  const state = states[machine.id];
  const area = areas.find((a) => a.id === machine.areaId);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost py-1.5" onClick={() => { select(machine.id); navigate('/'); }}>
          <ArrowLeft size={15} /> Back to site
        </button>
        <select
          className="input w-auto py-1.5"
          value={machine.id}
          onChange={(e) => navigate(`/machines/${e.target.value}`)}
          aria-label="Switch machine"
        >
          {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
        </select>
      </div>

      <div className="panel flex flex-wrap items-center gap-4 p-5">
        <div className="grid h-12 w-12 place-items-center rounded-2xl border border-accent/40 bg-accent/10 text-accent">
          <Boxes size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs text-accent">{machine.id}</div>
          <h1 className="text-xl font-semibold text-white">{machine.name}</h1>
          <div className="text-sm text-slate-400">{machine.typeLabel} · Area {area?.code} {area?.name}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {state && <StatePill state={state.state} />}
          {state && <DataModeBadge mode={state.dataMode} long />}
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-ink-600 bg-ink-900/60 p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition ${tab === t ? 'bg-accent/15 text-white ring-1 ring-accent/40' : 'text-slate-400 hover:text-white'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'Overview' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="panel h-[420px] overflow-hidden lg:col-span-3">
            <MachineViewer machine={machine} state={state} />
          </div>
          <div className="space-y-4 lg:col-span-2">
            <div className="panel p-4">
              <div className="panel-title">Machine information</div>
              <p className="mt-2 text-sm text-slate-300">{machine.description}</p>
              <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-slate-500">Rated speed</dt><dd className="text-right font-mono">{machine.nominalRpm} rpm</dd>
                <dt className="text-slate-500">Current speed</dt><dd className="text-right font-mono">{state ? Math.round(state.rpm) : '—'} rpm</dd>
                <dt className="text-slate-500">Sensors</dt><dd className="text-right">{machine.sensors.length}</dd>
                <dt className="text-slate-500">Last state change</dt><dd className="text-right font-mono text-xs">{state ? new Date(state.updatedAt).toLocaleString() : '—'}</dd>
              </dl>
              {state?.note && <p className="mt-3 rounded-lg border border-ink-600 bg-ink-900/60 p-2 text-xs text-slate-400">{state.note}</p>}
            </div>
            <div className="panel p-4">
              <div className="panel-title">Data source</div>
              {state && <p className="mt-2 text-sm text-slate-300">{MODE_META[state.dataMode].description}</p>}
              {machine.datasets.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {machine.datasets.map((d) => (
                    <li key={d.name} className="rounded-lg border border-ink-600 bg-ink-900/60 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white">{d.name}</span>
                        <span className="chip border-ink-500 text-slate-400">{d.status === 'planned' ? 'Import in Phase 3' : 'Imported'}</span>
                      </div>
                      <p className="mt-1 text-slate-400">{d.description}</p>
                      {d.readings && <p className="mt-1 font-mono text-slate-500">{d.readings.toLocaleString()} readings</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">No historical dataset for this machine. Readings will be clearly labelled simulation.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'Sensors & KPIs' && <SensorsTable machine={machine} />}
      {tab === 'Health & Anomalies' && (
        <PhasePanel phase={3} title="Health score and anomaly detection" items={[
          'Documented, machine-specific health score calculation',
          'Rule-based threshold and trend anomaly checks',
          'Isolation Forest integration for the wind turbines',
          'Explanation of why each reading was flagged',
        ]} />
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
          'CSV import with column mapping and validation',
          'Play, pause, timeline slider and speed controls',
          'All charts and the 3D view follow one playback timestamp',
          'Original timestamps preserved and labelled as historical',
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
