import { useEffect, useState } from 'react';
import type { MachineConfig, MachineReading } from '@dt/shared';
import { summarizeThresholds } from '@dt/shared';
import { LEVEL_META, formatValue } from '../../lib/sensors';

export function ThresholdBadge({ machine, reading }: { machine: MachineConfig; reading: MachineReading | undefined }) {
  const { level } = summarizeThresholds(machine, reading);
  return (
    <span className={`chip ${LEVEL_META[level].className}`} title="Threshold check only. Health scores arrive in Phase 3.">
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {LEVEL_META[level].label}
    </span>
  );
}

export function BreachList({ machine, reading }: { machine: MachineConfig; reading: MachineReading | undefined }) {
  const { breaches } = summarizeThresholds(machine, reading);
  if (!breaches.length) return <p className="text-xs text-slate-500">All readings are inside their configured thresholds.</p>;
  return (
    <ul className="space-y-1">
      {breaches.map((b) => {
        const s = machine.sensors.find((x) => x.key === b.key)!;
        return (
          <li key={b.key} className="flex justify-between text-xs" style={{ color: LEVEL_META[b.level].hex }}>
            <span>{b.label}</span>
            <span className="font-mono">{formatValue(s, b.value)} {s.unit}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** "Updated 2 s ago", refreshed every second. */
export function UpdatedAgo({ ts }: { ts: string | undefined }) {
  const [, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!ts) return <span className="text-slate-500">No reading yet</span>;
  const s = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 1000));
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="relative h-1.5 w-1.5 rounded-full bg-accent text-accent pulse-ring" />
      {s <= 1 ? 'Updated just now' : `Updated ${s}s ago`} · {new Date(ts).toLocaleTimeString([], { hour12: false })}
    </span>
  );
}
