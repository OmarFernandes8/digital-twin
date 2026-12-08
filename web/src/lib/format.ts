import type { DataMode, OperatingState } from '@dt/shared';

export const STATE_META: Record<OperatingState, { label: string; color: string; hex: string }> = {
  running: { label: 'Running', color: 'text-accent', hex: '#d7ff3a' },
  paused: { label: 'Paused', color: 'text-warn', hex: '#ff6b1a' },
  stopped: { label: 'Stopped', color: 'text-off', hex: '#64748b' },
  offline: { label: 'Offline', color: 'text-off', hex: '#5f666d' },
};

export const MODE_META: Record<DataMode, { label: string; short: string; className: string; description: string }> = {
  LIVE: {
    label: 'Live sensors',
    short: 'LIVE',
    className: 'border-ok/50 bg-ok/10 text-ok',
    description: 'Measurements received from connected physical sensors.',
  },
  HISTORICAL_REPLAY: {
    label: 'Historical replay',
    short: 'HISTORICAL',
    className: 'border-electric/50 bg-electric/10 text-blue-300',
    description: 'Previously recorded measurements played back from an imported dataset.',
  },
  SIMULATION: {
    label: 'Simulation',
    short: 'SIMULATION',
    className: 'border-warn/50 bg-warn/10 text-warn',
    description: 'Generated measurements used to demonstrate the system. Not physical measurements.',
  },
};

export function formatRange(min: number, max: number, unit: string, decimals = 1): string {
  return `${min.toFixed(decimals)} – ${max.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
}

export function timeAgo(iso: string | null): string {
  if (!iso) return '—';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)}m ago`;
}
