import type { SensorDefinition, SensorLevel } from '@dt/shared';

export const LEVEL_META: Record<SensorLevel, { label: string; hex: string; className: string }> = {
  normal: { label: 'Within thresholds', hex: '#22c55e', className: 'border-ok/40 bg-ok/10 text-ok' },
  warning: { label: 'Warning', hex: '#facc15', className: 'border-warn/50 bg-warn/10 text-warn' },
  critical: { label: 'Critical', hex: '#ef4444', className: 'border-crit/50 bg-crit/10 text-red-300' },
  unknown: { label: 'No reading', hex: '#64748b', className: 'border-ink-500 bg-ink-800 text-slate-400' },
};

export function formatValue(sensor: SensorDefinition, v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return v.toLocaleString(undefined, { minimumFractionDigits: sensor.decimals, maximumFractionDigits: sensor.decimals });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour12: false });
}
