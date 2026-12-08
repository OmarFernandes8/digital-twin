import type { HealthStatus, MachineConfig, OperatingState } from '@dt/shared';

export const HEALTH_META: Record<HealthStatus, { label: string; hex: string; className: string }> = {
  normal: { label: 'Healthy', hex: '#22c55e', className: 'border-ok/40 bg-ok/10 text-ok' },
  warning: { label: 'Degraded', hex: '#facc15', className: 'border-warn/50 bg-warn/10 text-warn' },
  critical: { label: 'Poor', hex: '#ef4444', className: 'border-crit/50 bg-crit/10 text-red-300' },
  unavailable: { label: 'Not scored', hex: '#64748b', className: 'border-ink-500 bg-ink-800 text-slate-400' },
};

export const HEALTH_FILTERS: Array<{ value: HealthStatus | 'all'; label: string }> = [
  { value: 'all', label: 'Any health' },
  { value: 'normal', label: 'Healthy (80–100)' },
  { value: 'warning', label: 'Degraded (60–79)' },
  { value: 'critical', label: 'Poor (below 60)' },
  { value: 'unavailable', label: 'Not scored (stopped or no data)' },
];

export const HEALTH_METHOD = [
  'Each sensor gets an excursion: 0 inside its normal band, 1 at its warning limit, 2 at its critical limit. Vibration judged relative to speed uses its residual from the fitted line instead (1 at 4σ).',
  'Sensor penalty = weight of the sensor kind × a curve rising 0 → 15 (warning) → 35 (critical), at most 40. Vibration weighs 1.0, temperature and statistics 0.9, pressure and flow 0.7, current 0.6, speed 0.4, power 0.3; wind speed is ignored.',
  'Condition penalty = the largest sensor penalty + 25% of the others, at most 60.',
  'Anomaly penalty = 0.8 × the share of recent readings flagged (in %), at most 30.',
  'Score = 100 − condition penalty − anomaly penalty. 80–100 healthy, 60–79 degraded, below 60 poor; a machine that is stopped, paused, offline or without data is not scored and shows grey.',
];

export interface SiteFilters {
  type: string;
  health: HealthStatus | 'all';
  area: string;
  state: OperatingState | 'all';
}

export const NO_FILTERS: SiteFilters = { type: 'all', health: 'all', area: 'all', state: 'all' };

export const filtersActive = (f: SiteFilters) => f.type !== 'all' || f.health !== 'all' || f.area !== 'all' || f.state !== 'all';

export function matchesFilters(
  machine: MachineConfig,
  state: OperatingState | undefined,
  health: HealthStatus | undefined,
  f: SiteFilters,
): boolean {
  return (
    (f.type === 'all' || machine.type === f.type) &&
    (f.area === 'all' || machine.areaId === f.area) &&
    (f.state === 'all' || (state ?? 'offline') === f.state) &&
    (f.health === 'all' || (health ?? 'unavailable') === f.health)
  );
}
