import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useSite } from '../store/site';
import { useLive } from '../store/live';
import { formatValue } from '../lib/sensors';
import { ThresholdBadge } from '../components/live/StatusBits';
import { DataModeBadge, StatePill } from '../components/ui/badges';
import { HealthBadge } from '../components/health/HealthBits';
import { ScenarioChip } from '../components/maintenance/Bits';

export function MachinesIndex() {
  const { machines, states, areas } = useSite();
  const latest = useLive((s) => s.latest);
  const health = useLive((s) => s.health);
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Machines</h1>
        <p className="text-sm text-slate-400">{machines.length} machines across {areas.length} site areas. Select one to open its dashboard.</p>
      </div>
      {areas.map((a) => (
        <section key={a.id}>
          <div className="panel-title mb-2">Area {a.code} · {a.name}</div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {machines.filter((m) => m.areaId === a.id).map((m) => {
              const st = states[m.id];
              return (
                <Link key={m.id} to={`/machines/${m.id}`} className="panel group p-4 transition hover:border-accent/50">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-accent">{m.id}</span>
                    {st && <StatePill state={st.state} />}
                    <ScenarioChip scenario={st?.scenario} />
                  </div>
                  <div className="mt-1 font-semibold text-white">{m.name}</div>
                  <div className="text-xs text-slate-400">{m.typeLabel}</div>
                  <dl className="mt-3 grid grid-cols-3 gap-2">
                    {m.sensors.filter((s) => s.primary).slice(0, 3).map((s) => (
                      <div key={s.key} className="rounded-lg border border-ink-600 bg-ink-900/60 px-2 py-1.5">
                        <dt className="truncate text-[10px] text-slate-500">{s.label}</dt>
                        <dd className="font-mono text-sm tabular-nums text-white">{formatValue(s, latest[m.id]?.values[s.key])}<span className="ml-1 text-[10px] text-slate-500">{s.unit}</span></dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      <HealthBadge score={health[m.id]?.score} status={health[m.id]?.status} compact />
                      <ThresholdBadge machine={m} reading={latest[m.id]} />
                      {st && <DataModeBadge mode={st.dataMode} />}
                    </div>
                    <ArrowRight size={16} className="text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-accent" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
