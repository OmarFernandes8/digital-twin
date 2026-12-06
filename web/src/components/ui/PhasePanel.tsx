import { Clock3 } from 'lucide-react';

/** Honest placeholder for a feature scheduled in a later development phase. */
export function PhasePanel({ phase, title, items }: { phase: number; title: string; items: string[] }) {
  return (
    <div className="panel p-6">
      <div className="flex items-center gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl border border-ink-500 bg-ink-800 text-accent">
          <Clock3 size={18} />
        </div>
        <div>
          <div className="panel-title">Scheduled for Phase {phase}</div>
          <div className="text-base font-semibold text-white">{title}</div>
        </div>
      </div>
      <ul className="mt-4 grid gap-2 text-sm text-slate-400 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
            {i}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-slate-500">Not built yet. This panel shows no sample or made-up data.</p>
    </div>
  );
}
