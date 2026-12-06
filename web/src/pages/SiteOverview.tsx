import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Home, List, Search, X } from 'lucide-react';
import { summarizeThresholds, evaluateSensor } from '@dt/shared';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { LEVEL_META, formatValue } from '../lib/sensors';
import { ThresholdBadge, UpdatedAgo } from '../components/live/StatusBits';
import { SiteScene } from '../three/SiteScene';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { STATE_META } from '../lib/format';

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
  const { machines, areas, states, selectedId, select, hover } = useSite();
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? machines.filter((m) => `${m.id} ${m.name} ${m.typeLabel}`.toLowerCase().includes(s)) : machines;
  }, [machines, q]);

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
                    <span className="h-2 w-2 shrink-0 rounded-full glow-dot" style={{ color: STATE_META[st?.state ?? 'offline'].hex, background: STATE_META[st?.state ?? 'offline'].hex }} />
                    <span className="w-14 shrink-0 font-mono text-[11px] text-accent/90">{m.id}</span>
                    <span className="truncate">{m.name}</span>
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

function SelectedPanel() {
  const { machines, states, areas, selectedId, showOverview } = useSite();
  const reading = useLive((s) => (selectedId ? s.latest[selectedId] : undefined));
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
        <ThresholdBadge machine={m} reading={reading} />
        {st && <DataModeBadge mode={st.dataMode} />}
      </div>
      <div className="mt-2 text-[11px] text-slate-500"><UpdatedAgo ts={reading?.ts} /></div>
      {st?.note && <p className="mt-2 text-xs text-slate-400">{st.note}</p>}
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
  const { machines, states, areas, connection, error, showLabels, toggleLabels, showOverview, focusArea, load } = useSite();
  const list = Object.values(states);
  const running = list.filter((s) => s.state === 'running').length;
  const stopped = list.filter((s) => s.state !== 'running').length;
  const latest = useLive((s) => s.latest);
  const alarms = machines.filter((m) => {
    const l = summarizeThresholds(m, latest[m.id]).level;
    return l === 'warning' || l === 'critical';
  }).length;
  const [listOpen, setListOpen] = useState(() => window.innerWidth >= 1280);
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
        <div className="flex flex-wrap gap-3">
          <Kpi label="Machines" value={machines.length} hint={`${areas.length} site areas`} />
          <Kpi label="Running" value={running} color="#22d3ee" hint="simulated state" />
          <Kpi label="Stopped / offline" value={stopped} color="#94a3b8" />
          <Kpi label="Threshold alerts" value={alarms} color={alarms ? '#facc15' : '#22c55e'} hint={alarms ? 'machines outside limits' : 'all within limits'} />
          <div className="panel hidden px-4 py-3 md:block">
            <div className="panel-title">Data source</div>
            <div className="mt-2"><DataModeBadge mode="SIMULATION" long /></div>
            <div className="mt-1 text-[11px] text-slate-500">Generated readings, updated every 2 s</div>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 gap-3">
          {listOpen && (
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
          <button className="btn-ghost py-1.5 text-xs" onClick={showOverview}><Home size={14} /> Full site</button>
          {areas.map((a) => (
            <button key={a.id} className="btn-ghost py-1.5 text-xs" onClick={() => focusArea(a.id)}>
              <span className="font-mono text-accent">{a.code}</span> {a.name}
            </button>
          ))}
          <button className={`btn-ghost py-1.5 text-xs ${listOpen ? 'border-accent/60' : ''}`} onClick={() => setListOpen((v) => !v)} aria-pressed={listOpen}>
            <List size={14} /> Machine list
          </button>
          <button className="btn-ghost py-1.5 text-xs" onClick={toggleLabels}>
            {showLabels ? <EyeOff size={14} /> : <Eye size={14} />} Labels
          </button>
          <div className="ml-auto hidden items-center gap-3 rounded-xl border border-ink-600 bg-ink-900/80 px-3 py-1.5 text-[11px] text-slate-400 lg:flex">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-accent" /> Running</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-off" /> Stopped</span>
            <span className="text-slate-500">Drag to rotate · Right-drag to pan · Scroll to zoom</span>
          </div>
        </div>
      </div>
    </div>
  );
}
