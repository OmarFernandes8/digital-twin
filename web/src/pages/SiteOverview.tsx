import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Filter, Flame, Home, List, Pause, Play, Car, PanelsTopLeft, Search, Square, X } from 'lucide-react';
import { actionAllowedFrom, can, CONTROL_ACTIONS, summarizeThresholds, evaluateSensor, type ControlAction, type MachineConfig, type OperatingState } from '@dt/shared';
import { useAuth, useRole } from '../store/auth';
import { cx } from '../lib/controls';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { LEVEL_META, formatValue } from '../lib/sensors';
import { ThresholdBadge, UpdatedAgo } from '../components/live/StatusBits';
import { SiteScene } from '../three/SiteScene';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { STATE_META } from '../lib/format';
import { HEALTH_FILTERS, HEALTH_META, filtersActive, matchesFilters } from '../lib/health';
import { HealthBadge } from '../components/health/HealthBits';

function FilterBar() {
  const { machines, areas, states, filters, setFilters, clearFilters } = useSite();
  const health = useLive((s) => s.health);
  const types = useMemo(() => [...new Map(machines.map((m) => [m.type, m.typeLabel])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [machines]);
  const shown = machines.filter((m) => matchesFilters(m, states[m.id]?.state, health[m.id]?.status, filters)).length;
  return (
    <div className="panel pointer-events-auto flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
      <Filter size={14} className="text-accent" />
      <select className="input w-auto py-1 text-xs" value={filters.type} onChange={(e) => setFilters({ type: e.target.value })} aria-label="Filter by machine type">
        <option value="all">All types</option>
        {types.map(([t, l]) => <option key={t} value={t}>{l}</option>)}
      </select>
      <select className="input w-auto py-1 text-xs" value={filters.health} onChange={(e) => setFilters({ health: e.target.value as typeof filters.health })} aria-label="Filter by health">
        {HEALTH_FILTERS.map((h) => <option key={h.value} value={h.value}>{h.label}</option>)}
      </select>
      <select className="input w-auto py-1 text-xs" value={filters.area} onChange={(e) => setFilters({ area: e.target.value })} aria-label="Filter by area">
        <option value="all">All areas</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
      </select>
      <select className="input w-auto py-1 text-xs" value={filters.state} onChange={(e) => setFilters({ state: e.target.value as typeof filters.state })} aria-label="Filter by operating state">
        <option value="all">Any state</option>
        {(['running', 'paused', 'stopped', 'offline'] as const).map((st) => <option key={st} value={st}>{STATE_META[st].label}</option>)}
      </select>
      <span className="text-slate-400">{shown} of {machines.length} shown</span>
      {filtersActive(filters) && <button className="text-accent hover:underline" onClick={clearFilters}>Clear</button>}
    </div>
  );
}

function Kpi({ label, value, hint, color }: { label: string; value: string | number; hint?: string; color?: string }) {
  return (
    <div className="panel min-w-[120px] px-4 py-3">
      <div className="panel-title">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold" style={{ color: color ?? '#fff' }}>{value}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

function MachineList() {
  const { machines, areas, states, selectedId, select, hover, filters, heatmap } = useSite();
  const health = useLive((s) => s.health);
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return machines.filter(
      (m) => (!s || `${m.id} ${m.name} ${m.typeLabel}`.toLowerCase().includes(s)) && matchesFilters(m, states[m.id]?.state, health[m.id]?.status, filters),
    );
  }, [machines, q, states, health, filters]);

  return (
    <div className="panel pointer-events-auto flex max-h-full w-72 flex-col overflow-hidden">
      <div className="border-b border-ink-600 p-3">
        <div className="panel-title mb-2">Machines ({machines.length})</div>
        <label className="relative block">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input className="input py-1.5 pl-8 text-xs" placeholder="Search ID, name or type" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {!filtered.length && <p className="p-3 text-xs text-slate-400">No machine matches the search and filters.</p>}
        {areas.map((a) => {
          const list = filtered.filter((m) => m.areaId === a.id);
          if (!list.length) return null;
          return (
            <div key={a.id} className="mb-2">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                {a.code} · {a.name}
              </div>
              {list.map((m) => {
                const st = states[m.id];
                const active = selectedId === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => select(m.id)}
                    onMouseEnter={() => hover(m.id)}
                    onMouseLeave={() => hover(null)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                      active ? 'bg-accent/15 text-white ring-1 ring-accent/50' : 'text-slate-300 hover:bg-ink-700/60'
                    }`}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full glow-dot" style={(() => {
                      const hex = heatmap ? HEALTH_META[health[m.id]?.status ?? 'unavailable'].hex : STATE_META[st?.state ?? 'offline'].hex;
                      return { color: hex, background: hex };
                    })()} />
                    <span className="w-14 shrink-0 font-mono text-[11px] text-accent/90">{m.id}</span>
                    <span className="min-w-0 flex-1 truncate">{m.name}</span>
                    <span className="shrink-0 font-mono text-[10px]" style={{ color: HEALTH_META[health[m.id]?.status ?? 'unavailable'].hex }} title="Health score">{health[m.id]?.score ?? '—'}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const QUICK: Array<{ action: ControlAction; icon: typeof Play }> = [
  { action: 'start', icon: Play },
  { action: 'pause', icon: Pause },
  { action: 'stop', icon: Square },
];

/**
 * Start / Pause / Stop from the site view. Supervisors and administrators apply them at once;
 * operators are sent to the request workflow (it needs a second approval); visitors see a note.
 * Every action changes only the simulated machine.
 */
function QuickControls({ machine, state }: { machine: MachineConfig; state: OperatingState | undefined }) {
  const role = useRole();
  const user = useAuth((s) => s.user);
  const refresh = useSite((s) => s.refreshStates);
  const [busy, setBusy] = useState<ControlAction | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setMsg(null), [machine.id]);

  if (!user) {
    return <p className="mt-3 border-t border-ink-600 pt-3 text-[11px] text-slate-500">Staff can start and pause machines here after signing in.</p>;
  }
  if (!can(role, 'control:approve')) {
    if (!can(role, 'control:request')) return null;
    return (
      <div className="mt-3 border-t border-ink-600 pt-3 text-[11px] text-slate-400">
        Your role sends control requests for approval.{' '}
        <Link to={`/machines/${machine.id}?tab=controls`} className="text-accent hover:underline">Request a start or pause</Link>
      </div>
    );
  }
  const run = async (action: ControlAction) => {
    setBusy(action);
    setMsg(null);
    try {
      await cx.direct(machine.id, action);
      await refresh();
      setMsg({ ok: true, text: `${CONTROL_ACTIONS[action].label} applied to the simulated machine.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'The action failed' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mt-3 border-t border-ink-600 pt-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="panel-title">Simulated control</span>
        <span className="text-[10px] text-slate-500">no physical equipment</span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {QUICK.map(({ action, icon: Icon }) => {
          const allowed = actionAllowedFrom(action, state);
          return (
            <button key={action} className="btn-ghost px-2 py-1.5" disabled={!allowed || busy !== null} onClick={() => run(action)}
              title={allowed ? `${CONTROL_ACTIONS[action].label} ${machine.id} in the simulation` : `Not available while ${state ?? 'unknown'}`}>
              {busy === action ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon size={14} />}
              {CONTROL_ACTIONS[action].label}
            </button>
          );
        })}
      </div>
      {msg && <p className={`mt-2 text-[11px] ${msg.ok ? 'text-ok' : 'text-crit'}`} role="status">{msg.text}</p>}
      <p className="mt-1.5 text-[10px] leading-snug text-slate-500">Applied at once and recorded in the audit log. This is not an emergency stop.</p>
    </div>
  );
}

function SelectedPanel() {
  const { machines, states, areas, selectedId, showOverview } = useSite();
  const reading = useLive((s) => (selectedId ? s.latest[selectedId] : undefined));
  const health = useLive((s) => (selectedId ? s.health[selectedId] : undefined));
  const m = machines.find((x) => x.id === selectedId);
  if (!m) return null;
  const st = states[m.id];
  const area = areas.find((a) => a.id === m.areaId);
  return (
    <div className="panel pointer-events-auto w-80 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-mono text-xs text-accent">{m.id}</div>
          <div className="text-lg font-semibold text-white">{m.name}</div>
          <div className="text-xs text-slate-400">{m.typeLabel} · Area {area?.code} {area?.name}</div>
        </div>
        <button className="rounded-lg p-1 text-slate-400 hover:bg-ink-700 hover:text-white" onClick={showOverview} aria-label="Close and return to site view">
          <X size={16} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {st && <StatePill state={st.state} />}
        <HealthBadge score={health?.score} status={health?.status} />
        <ThresholdBadge machine={m} reading={reading} />
        {st && <DataModeBadge mode={st.dataMode} />}
      </div>
      <div className="mt-2 text-[11px] text-slate-500"><UpdatedAgo ts={reading?.ts} /></div>
      {st?.note && <p className="mt-2 text-xs text-slate-400">{st.note}</p>}
      {health && health.components.length > 0 && (
        <p className="mt-2 text-[11px] text-slate-400">Lowest factor: <span className="text-slate-200">{health.components[0].label}</span> ({health.components[0].reason})</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        {m.sensors.filter((s) => s.primary).slice(0, 4).map((s) => {
          const v = reading?.values[s.key];
          const l = evaluateSensor(s, v, reading?.state);
          return (
            <div key={s.key} className="rounded-lg border border-ink-600 bg-ink-900/60 p-2" style={{ borderColor: l === 'warning' || l === 'critical' ? LEVEL_META[l].hex : undefined }}>
              <div className="truncate text-slate-500">{s.label}</div>
              <div className="font-mono text-sm tabular-nums text-white">{formatValue(s, v)} <span className="text-[10px] text-slate-400">{s.unit}</span></div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[11px] text-slate-500">{m.sensors.length} sensors · open the dashboard for all readings and charts</div>
      <QuickControls machine={m} state={st?.state} />
      <div className="mt-4 flex gap-2">
        <Link to={`/machines/${m.id}`} className="btn-primary flex-1">
          Open dashboard <ArrowRight size={15} />
        </Link>
        <button className="btn-ghost" onClick={showOverview} title="Back to full site view">
          <ArrowLeft size={15} /> Site
        </button>
      </div>
    </div>
  );
}

export function SiteOverview() {
  const { machines, states, areas, connection, error, showLabels, toggleLabels, showOverview, focusArea, load, heatmap, toggleHeatmap, filters } = useSite();
  const health = useLive((s) => s.health);
  const scored = Object.values(health).filter((h) => h.score !== null);
  const avgHealth = scored.length ? Math.round(scored.reduce((a, h) => a + h.score!, 0) / scored.length) : null;
  const lowHealth = scored.filter((h) => h.status !== 'normal').length;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const list = Object.values(states);
  const running = list.filter((s) => s.state === 'running').length;
  const stopped = list.filter((s) => s.state !== 'running').length;
  const latest = useLive((s) => s.latest);
  const alarms = machines.filter((m) => {
    const l = summarizeThresholds(m, latest[m.id]).level;
    return l === 'warning' || l === 'critical';
  }).length;
  const [listOpen, setListOpen] = useState(() => window.innerWidth >= 1280);
  // Hide the summary cards and the machine list for a clear view of the 3D site (remembered, H key).
  const [panelsHidden, setPanelsHidden] = useState(() => localStorage.getItem('dt-hide-panels') === '1');
  useEffect(() => localStorage.setItem('dt-hide-panels', panelsHidden ? '1' : '0'), [panelsHidden]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== 'h' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      setPanelsHidden((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    // On narrower screens close the list when a machine is chosen so the 3D view stays visible.
    return useSite.subscribe((s, prev) => {
      if (s.selectedId && s.selectedId !== prev.selectedId && window.innerWidth < 1280) setListOpen(false);
    });
  }, []);

  return (
    <div className="absolute inset-0">
      <SiteScene />

      {connection === 'offline' && !machines.length && (
        <div className="absolute inset-0 grid place-items-center bg-ink-950/80">
          <div className="panel max-w-sm p-6 text-center">
            <div className="text-base font-semibold text-white">Cannot reach the API</div>
            <p className="mt-2 text-sm text-slate-400">{error}</p>
            <button className="btn-primary mt-4" onClick={() => void load()}>Retry</button>
          </div>
        </div>
      )}
      {connection === 'connecting' && !machines.length && (
        <div className="absolute inset-0 grid place-items-center text-sm text-slate-400">Loading industrial site…</div>
      )}

      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-4">
        <div className={`flex flex-wrap gap-3 ${panelsHidden ? 'hidden' : ''}`}>
          <Kpi label="Machines" value={machines.length} hint={`${areas.length} site areas`} />
          <Kpi label="Running" value={running} color="#d7ff3a" hint="simulated state" />
          <Kpi label="Stopped / offline" value={stopped} color="#9aa0a6" />
          <Kpi label="Threshold alerts" value={alarms} color={alarms ? '#ff6b1a' : '#22c55e'} hint={alarms ? 'machines outside limits' : 'all within limits'} />
          <Kpi label="Average health" value={avgHealth ?? '—'} color={avgHealth === null ? '#9aa0a6' : HEALTH_META[avgHealth >= 80 ? 'normal' : avgHealth >= 60 ? 'warning' : 'critical'].hex}
            hint={lowHealth ? `${lowHealth} below 80` : `${scored.length} machines scored`} />
          <div className="panel hidden px-4 py-3 md:block">
            <div className="panel-title">Data source</div>
            <div className="mt-2"><DataModeBadge mode="SIMULATION" long /></div>
            <div className="mt-1 text-[11px] text-slate-500">Generated readings, updated every 2 s</div>
          </div>
        </div>

        {!panelsHidden && (filtersOpen || filtersActive(filters)) && <div className="flex"><FilterBar /></div>}

        <div className="flex min-h-0 flex-1 gap-3">
          {listOpen && !panelsHidden && (
            <div className="flex min-h-0">
              <MachineList />
            </div>
          )}
          <div className="flex-1" />
          <div className="flex flex-col justify-end">
            <SelectedPanel />
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button className={`btn-ghost py-1.5 text-xs ${panelsHidden ? 'border-accent text-white' : ''}`} onClick={() => setPanelsHidden((v) => !v)} aria-pressed={panelsHidden}
            title="Hide or show the summary cards and machine list (H)">
            <PanelsTopLeft size={14} /> {panelsHidden ? 'Show panels' : 'Hide panels'}
          </button>
          <button className="btn-ghost py-1.5 text-xs" onClick={showOverview}><Home size={14} /> Full site</button>
          {areas.map((a) => (
            <button key={a.id} className="btn-ghost py-1.5 text-xs" onClick={() => focusArea(a.id)}>
              <span className="font-mono text-accent">{a.code}</span> {a.name}
            </button>
          ))}
          <button className="btn-ghost py-1.5 text-xs" onClick={() => focusArea('entrance')} title="Gate, car park, office and warehouse">
            <Car size={14} /> Entrance &amp; parking
          </button>
          <button className={`btn-ghost py-1.5 text-xs ${listOpen ? 'border-accent/60' : ''}`} onClick={() => setListOpen((v) => !v)} aria-pressed={listOpen}>
            <List size={14} /> Machine list
          </button>
          <button className={`btn-ghost py-1.5 text-xs ${filtersOpen || filtersActive(filters) ? 'border-accent/60' : ''}`} onClick={() => setFiltersOpen((v) => !v)} aria-pressed={filtersOpen}>
            <Filter size={14} /> Filters{filtersActive(filters) ? ' •' : ''}
          </button>
          <button className={`btn-ghost py-1.5 text-xs ${heatmap ? 'border-accent/60 text-white' : ''}`} onClick={toggleHeatmap} aria-pressed={heatmap}>
            <Flame size={14} /> Health heatmap
          </button>
          <button className="btn-ghost py-1.5 text-xs" onClick={toggleLabels}>
            {showLabels ? <EyeOff size={14} /> : <Eye size={14} />} Labels
          </button>
          <div className="ml-auto hidden items-center gap-3 rounded-xl border border-ink-600 bg-ink-900/80 px-3 py-1.5 text-[11px] text-slate-400 lg:flex">
            {heatmap ? (
              (['normal', 'warning', 'critical', 'unavailable'] as const).map((h) => (
                <span key={h} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: HEALTH_META[h].hex }} /> {HEALTH_META[h].label}</span>
              ))
            ) : (
              <>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" /> Running</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-off" /> Stopped</span>
              </>
            )}
            <span className="text-slate-500">Drag to rotate · Right-drag to pan · Scroll to zoom</span>
          </div>
        </div>
      </div>
    </div>
  );
}
