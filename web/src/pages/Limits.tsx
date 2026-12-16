import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Save, SlidersHorizontal, UserCheck } from 'lucide-react';
import {
  defaultLimits, evaluateSensor, normalizeLimits, validateLimits,
  type AuditEvent, type MachineConfig, type SensorDefinition, type SensorThresholds, type ThresholdDirection,
} from '@dt/shared';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { overrideFor, useLimits } from '../store/limits';
import { api } from '../lib/api';
import { errorText } from '../lib/maintenance';
import { timeAgo } from '../lib/format';
import { formatValue, LEVEL_META } from '../lib/sensors';
import { RequirePermission } from '../components/ui/RequirePermission';

type Field = 'warnLow' | 'critLow' | 'warnHigh' | 'critHigh';
const FIELDS: Array<{ key: Field; label: string; side: 'low' | 'high' }> = [
  { key: 'critLow', label: 'Critical below', side: 'low' },
  { key: 'warnLow', label: 'Warning below', side: 'low' },
  { key: 'warnHigh', label: 'Warning above', side: 'high' },
  { key: 'critHigh', label: 'Critical above', side: 'high' },
];
const DIRECTIONS: Array<{ value: ThresholdDirection; label: string }> = [
  { value: 'high', label: 'High values' },
  { value: 'low', label: 'Low values' },
  { value: 'both', label: 'Both' },
];

interface Draft { direction: ThresholdDirection; values: Record<Field, string>; reason: string }

const toDraft = (t: SensorThresholds | undefined): Draft => ({
  direction: t?.direction ?? 'high',
  values: {
    warnLow: t?.warnLow?.toString() ?? '', critLow: t?.critLow?.toString() ?? '',
    warnHigh: t?.warnHigh?.toString() ?? '', critHigh: t?.critHigh?.toString() ?? '',
  },
  reason: '',
});

function fromDraft(d: Draft): SensorThresholds {
  const t: SensorThresholds = { direction: d.direction };
  for (const f of FIELDS) {
    const raw = d.values[f.key].trim();
    if (raw !== '') t[f.key] = Number(raw);
  }
  return normalizeLimits(t);
}

function limitsText(t: SensorThresholds | undefined, unit: string): string {
  if (!t) return 'None';
  const u = unit ? ` ${unit}` : '';
  const p: string[] = [];
  if (t.warnLow !== undefined) p.push(`warn < ${t.warnLow}`);
  if (t.critLow !== undefined) p.push(`crit < ${t.critLow}`);
  if (t.warnHigh !== undefined) p.push(`warn > ${t.warnHigh}`);
  if (t.critHigh !== undefined) p.push(`crit > ${t.critHigh}`);
  return p.length ? `${p.join(' · ')}${u}` : 'None';
}

function SensorLimitCard({ machine, sensor, onSaved }: { machine: MachineConfig; sensor: SensorDefinition; onSaved: () => void }) {
  const overrides = useLimits((s) => s.overrides);
  const o = overrideFor(overrides, machine.id, sensor.key);
  const reading = useLive((s) => s.latest[machine.id]);
  const value = reading?.values[sensor.key];
  const def = defaultLimits(machine.id, sensor.key);
  const [draft, setDraft] = useState<Draft>(() => toDraft(sensor.thresholds));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // A change made elsewhere (another administrator, a reset) refreshes the form.
  const current = JSON.stringify(sensor.thresholds ?? null);
  useEffect(() => { setDraft(toDraft(sensor.thresholds)); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = fromDraft(draft);
  const problem = validateLimits(next);
  const changed = JSON.stringify(next) !== JSON.stringify(normalizeLimits(sensor.thresholds ?? { direction: draft.direction }));
  const reasonOk = draft.reason.trim().length >= 5;
  const preview = typeof value === 'number' && !problem ? evaluateSensor({ ...sensor, thresholds: next }, value, reading?.state) : null;
  const insideBand =
    !problem && ((next.warnHigh !== undefined && next.warnHigh < sensor.normalMax) || (next.warnLow !== undefined && next.warnLow > sensor.normalMin));

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await api(`/limits/${machine.id}/${sensor.key}`, { method: 'PUT', body: JSON.stringify({ ...next, reason: draft.reason.trim() }) });
      setMsg({ ok: true, text: 'Saved. The live checks, health score and alerts now use these limits.' });
      await useLimits.getState().load();
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    setBusy(true); setMsg(null);
    try {
      await api(`/limits/${machine.id}/${sensor.key}`, { method: 'DELETE' });
      setMsg({ ok: true, text: 'Back to the default limits.' });
      await useLimits.getState().load();
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const shown = FIELDS.filter((f) => draft.direction === 'both' || f.side === draft.direction);
  const level = typeof value === 'number' ? evaluateSensor(sensor, value, reading?.state) : 'unknown';

  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base text-white">{sensor.label}</h3>
          <div className="mt-0.5 text-xs text-slate-500">
            Normal operating band {formatValue(sensor, sensor.normalMin)}–{formatValue(sensor, sensor.normalMax)} {sensor.unit}
          </div>
        </div>
        <div className="text-right">
          <div className="font-mono text-lg text-white">
            {formatValue(sensor, value)} <span className="text-xs text-slate-500">{sensor.unit}</span>
          </div>
          <span className={`chip ${LEVEL_META[level].className}`}>{LEVEL_META[level].label}</span>
        </div>
      </div>

      <div className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
        <div className="text-slate-500">Default (demonstration): <span className="font-mono text-slate-300">{limitsText(def, sensor.unit)}</span></div>
        <div className="text-slate-500">
          In use: <span className="font-mono text-slate-300">{limitsText(sensor.thresholds, sensor.unit)}</span>
          {o && <span className="chip ml-2 border-accent/50 bg-accent/10 text-accent"><UserCheck size={11} /> Expert</span>}
        </div>
      </div>
      {o && (
        <p className="mt-2 border-l-2 border-accent/60 pl-2 text-xs text-slate-400">
          Set by {o.updatedBy ?? 'an administrator'} {timeAgo(o.updatedAt)}: “{o.reason}”
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-400">
          Alarm on
          <select className="input mt-1 block w-36" value={draft.direction}
            onChange={(e) => setDraft({ ...draft, direction: e.target.value as ThresholdDirection })}>
            {DIRECTIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </label>
        {shown.map((f) => (
          <label key={f.key} className="text-xs text-slate-400">
            {f.label}{sensor.unit ? ` (${sensor.unit})` : ''}
            <input className="input mt-1 block w-32 font-mono" type="number" step="any" inputMode="decimal"
              placeholder={f.key.startsWith('crit') ? 'optional' : 'required'}
              value={draft.values[f.key]} onChange={(e) => setDraft({ ...draft, values: { ...draft.values, [f.key]: e.target.value } })} />
          </label>
        ))}
      </div>

      <label className="mt-3 block text-xs text-slate-400">
        Reason and source of the limits (required)
        <input className="input mt-1 block w-full" maxLength={500}
          placeholder="e.g. Manufacturer manual: insulation class F, alarm at 85 °C"
          value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} />
      </label>

      {changed && problem && <p className="mt-2 text-xs text-crit">{problem}</p>}
      {changed && !problem && insideBand && (
        <p className="mt-2 text-xs text-warn">
          This limit lies inside the normal operating band, so the simulated machine will raise warnings during normal running.
        </p>
      )}
      {changed && !problem && preview && (
        <p className="mt-2 text-xs text-slate-400">
          With these limits the current reading would be: <span className="font-semibold text-white">{LEVEL_META[preview].label}</span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary py-1.5 text-xs" disabled={busy || !changed || !!problem || !reasonOk} onClick={save}>
          <Save size={14} /> Save limits
        </button>
        {o && (
          <button className="btn-ghost py-1.5 text-xs" disabled={busy} onClick={reset}>
            <RotateCcw size={14} /> Reset to default
          </button>
        )}
        {changed && !reasonOk && !problem && <span className="text-xs text-slate-500">Add a reason of at least 5 characters to save.</span>}
        {msg && <span className={`text-xs ${msg.ok ? 'text-ok' : 'text-crit'}`}>{msg.text}</span>}
      </div>
    </section>
  );
}

function History({ machineId, refresh }: { machineId: string; refresh: number }) {
  const [list, setList] = useState<AuditEvent[] | null>(null);
  useEffect(() => {
    api<AuditEvent[]>(`/limits/history?machineId=${encodeURIComponent(machineId)}`).then(setList).catch(() => setList([]));
  }, [machineId, refresh]);
  return (
    <section className="panel p-4">
      <div className="panel-title">Change history · {machineId}</div>
      {!list ? (
        <p className="mt-2 text-xs text-slate-500">Loading…</p>
      ) : list.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">No expert changes yet. This machine uses the demonstration limits.</p>
      ) : (
        <ul className="mt-2 divide-y divide-ink-700 text-xs">
          {list.map((e) => (
            <li key={e.id} className="py-2">
              <div className="text-slate-300">{e.summary}</div>
              <div className="mt-0.5 text-slate-500">{e.actorName} · {new Date(e.at).toLocaleString()}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LimitsEditor() {
  const machines = useSite((s) => s.machines);
  const overrides = useLimits((s) => s.overrides);
  const [id, setId] = useState('MT-001');
  const [refresh, setRefresh] = useState(0);
  const machine = useMemo(() => machines.find((m) => m.id === id) ?? machines[0], [machines, id]);
  const count = (mid: string) => overrides.filter((o) => o.machineId === mid).length;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2"><SlidersHorizontal size={22} className="text-accent" /> Warning limits</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-400">
          Replace the demonstration limits with limits from your professional knowledge: manufacturer data, standards or site
          experience. A change applies at once to the live threshold checks, health scores, alerts, charts and the AI assistant.
          Each change is stored with its reason and author, so the expert knowledge behind every alarm is documented and can later
          serve as labelled reference data for training and evaluating machine-learning models.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
        <nav className="panel h-fit p-2" aria-label="Machines">
          {machines.map((m) => (
            <button key={m.id} onClick={() => setId(m.id)}
              className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${m.id === machine?.id ? 'bg-ink-700 text-white' : 'text-slate-400 hover:bg-ink-800'}`}>
              <span><span className="font-mono text-accent">{m.id}</span> <span className="ml-1">{m.name}</span></span>
              {count(m.id) > 0 && <span className="chip border-accent/50 text-accent">{count(m.id)}</span>}
            </button>
          ))}
        </nav>

        {machine && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-white">{machine.id} · {machine.name}</h2>
              <Link to={`/machines/${machine.id}`} className="btn-ghost py-1.5 text-xs">Open machine dashboard</Link>
            </div>
            {machine.sensors.map((s) => (
              <SensorLimitCard key={`${machine.id}/${s.key}`} machine={machine} sensor={s} onSaved={() => setRefresh((n) => n + 1)} />
            ))}
            <History machineId={machine.id} refresh={refresh} />
            <p className="text-xs text-slate-500">
              Limits apply to the simulated live data and to replays in the browser. Readings stay simulated; nothing is sent to real equipment.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export function Limits() {
  return (
    <RequirePermission permission="limits:manage">
      <LimitsEditor />
    </RequirePermission>
  );
}
