import { memo, useMemo } from 'react';
import { Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from 'recharts';
import type { MachineReading, SensorDefinition } from '@dt/shared';
import { evaluateSensor } from '@dt/shared';
import { LEVEL_META, formatTime, formatValue } from '../../lib/sensors';

interface Props {
  sensor: SensorDefinition;
  history: MachineReading[];
  height?: number;
}

/**
 * Time-series chart for one sensor: the normal band is shaded, warning and critical
 * limits are dashed lines, and gaps (null values while stopped) are left empty.
 */
export const SensorChart = memo(function SensorChart({ sensor, history, height = 190 }: Props) {
  const data = useMemo(
    () => history.map((r) => ({ t: new Date(r.ts).getTime(), v: r.values[sensor.key] ?? null })),
    [history, sensor.key],
  );
  const t = sensor.thresholds;
  const values = data.map((d) => d.v).filter((v): v is number => v !== null);
  const latest = history[history.length - 1]?.values[sensor.key];
  const level = evaluateSensor(sensor, latest, history[history.length - 1]?.state);

  // Domain: data, the normal band and the nearest warning limit so the margin is visible.
  const domain = useMemo(() => {
    const pts = [...values, sensor.normalMin, sensor.normalMax];
    if (t?.warnHigh !== undefined) pts.push(t.warnHigh);
    if (t?.warnLow !== undefined) pts.push(t.warnLow);
    const lo = Math.min(...pts);
    const hi = Math.max(...pts);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
    return [lo - pad, hi + pad] as [number, number];
  }, [values, sensor, t]);
  const inDomain = (v?: number) => v !== undefined && v >= domain[0] && v <= domain[1];

  return (
    <div className="panel p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <div>
          <div className="text-sm font-medium text-white">{sensor.label}</div>
          <div className="text-[11px] text-slate-500">{sensor.unit || 'dimensionless'}{sensor.unitNote ? ` · ${sensor.unitNote}` : ''}</div>
        </div>
        <div className="text-right">
          <span className="font-mono text-lg tabular-nums" style={{ color: level === 'normal' ? '#fff' : LEVEL_META[level].hex }}>
            {formatValue(sensor, latest)}
          </span>
          {sensor.unit && <span className="ml-1 text-xs text-slate-400">{sensor.unit}</span>}
        </div>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#13233f" vertical={false} />
            <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickFormatter={(v: number) => formatTime(new Date(v).toISOString())}
              stroke="#475569" tick={{ fontSize: 10 }} minTickGap={40} />
            <YAxis domain={domain} stroke="#475569" tick={{ fontSize: 10 }} width={48}
              tickFormatter={(v: number) => v.toFixed(Math.min(sensor.decimals, 2))} allowDataOverflow />
            <ReferenceArea y1={sensor.normalMin} y2={sensor.normalMax} fill="#2dd4bf" fillOpacity={0.07} strokeOpacity={0} />
            {inDomain(t?.warnHigh) && <ReferenceLine y={t!.warnHigh} stroke="#facc15" strokeDasharray="4 4" label={{ value: 'warn', fill: '#facc15', fontSize: 10, position: 'insideTopRight' }} />}
            {inDomain(t?.warnLow) && <ReferenceLine y={t!.warnLow} stroke="#facc15" strokeDasharray="4 4" label={{ value: 'warn', fill: '#facc15', fontSize: 10, position: 'insideBottomRight' }} />}
            {inDomain(t?.critHigh) && <ReferenceLine y={t!.critHigh} stroke="#ef4444" strokeDasharray="4 4" />}
            {inDomain(t?.critLow) && <ReferenceLine y={t!.critLow} stroke="#ef4444" strokeDasharray="4 4" />}
            <Tooltip
              contentStyle={{ background: '#0a1427', border: '1px solid #1c3053', borderRadius: 10, fontSize: 12 }}
              labelFormatter={(v) => formatTime(new Date(Number(v)).toISOString())}
              formatter={(v) => [`${formatValue(sensor, v as number)} ${sensor.unit}`, sensor.label]}
            />
            <Line type="monotone" dataKey="v" stroke="#22d3ee" strokeWidth={1.6} dot={false} isAnimationActive={false} connectNulls={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});
