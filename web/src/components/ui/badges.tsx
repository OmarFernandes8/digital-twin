import type { DataMode, OperatingState } from '@dt/shared';
import { MODE_META, STATE_META } from '../../lib/format';

export function DataModeBadge({ mode, long = false }: { mode: DataMode; long?: boolean }) {
  const m = MODE_META[mode];
  return (
    <span className={`chip ${m.className}`} title={m.description}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {long ? m.label.toUpperCase() : m.short}
    </span>
  );
}

export function StatePill({ state }: { state: OperatingState }) {
  const s = STATE_META[state];
  return (
    <span className="chip border-ink-500 bg-ink-800/80" style={{ color: s.hex }}>
      <span className={`relative h-2 w-2 rounded-full bg-current ${state === 'running' ? 'pulse-ring' : ''}`} />
      {s.label}
    </span>
  );
}
