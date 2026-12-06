import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useSite } from '../store/site';
import { DataModeBadge, StatePill } from '../components/ui/badges';

export function MachinesIndex() {
  const { machines, states, areas } = useSite();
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
                  </div>
                  <div className="mt-1 font-semibold text-white">{m.name}</div>
                  <div className="text-xs text-slate-400">{m.typeLabel}</div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {m.sensors.map((s) => (
                      <span key={s.key} className="rounded-md border border-ink-600 bg-ink-900/60 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {s.label}{s.unit ? ` (${s.unit})` : ''}
                      </span>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    {st && <DataModeBadge mode={st.dataMode} />}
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
