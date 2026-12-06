import { memo } from 'react';
import type { MachineReading, SensorDefinition } from '@dt/shared';
import { evaluateSensor } from '@dt/shared';
import { LEVEL_META, formatValue } from '../../lib/sensors';
import { MODE_META } from '../../lib/format';

/** Minimal SVG sparkline of the last N values. */
function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <div className="h-8" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - min) / span) * 26 - 2}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

interface Props {
  sensor: SensorDefinition;
  reading: MachineReading | undefined;
  history?: MachineReading[];
  compact?: boolean;
}

export const KpiCard = memo(function KpiCard({ sensor, reading, history = [], compact }: Props) {
  const value = reading?.values[sensor.key];
  const level = evaluateSensor(sensor, value, reading?.state);
  const meta = LEVEL_META[level];
  const series = history.slice(-60).map((r) => r.values[sensor.key]).filter((v): v is number => typeof v === 'number');
  const machineMode = reading?.mode ?? 'SIMULATION';
  const source = sensor.source ?? machineMode;

  return (
    <div className="panel relative overflow-hidden p-3.5" style={{ borderColor: level === 'warning' || level === 'critical' ? meta.hex : undefined }}>
      <div className="absolute inset-x-0 top-0 h-0.5" style={{ background: meta.hex, opacity: level === 'normal' ? 0.35 : 1 }} />
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-slate-400">{sensor.label}</div>
        <span className="h-2 w-2 shrink-0 rounded-full glow-dot" style={{ color: meta.hex, background: meta.hex }} title={meta.label} />
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-semibold tabular-nums text-white">{formatValue(sensor, value)}</span>
        {sensor.unit && <span className="text-xs text-slate-400">{sensor.unit}</span>}
      </div>
      {!compact && <Sparkline values={series} color={level === 'normal' ? '#22d3ee' : meta.hex} />}
      <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
        <span>Normal {formatValue(sensor, sensor.normalMin)}–{formatValue(sensor, sensor.normalMax)}</span>
        {source !== machineMode && (
          <span className={source === 'SIMULATION' ? 'text-warn/80' : 'text-blue-300'}>{MODE_META[source].short}</span>
        )}
      </div>
      {sensor.unitNote && <div className="mt-1 text-[10px] text-amber-200/70">{sensor.unitNote}</div>}
    </div>
  );
});
