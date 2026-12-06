import { memo, useMemo } from 'react';
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DatasetSummary } from '@dt/shared';
import { axisTime } from '../../lib/datasets';

const MAX_POINTS = 1400;
const MARGIN = { top: 6, right: 10, bottom: 0, left: 0 };
const Y_WIDTH = 52;
const X_HEIGHT = 26;

export interface SeriesPoint {
  t: number;
  v: number | null;
  i: number;
  /** The value again when the reading is flagged, so it is drawn as a dot. */
  f?: number | null;
}

/**
 * Keeps the minimum and maximum of each bucket so spikes survive downsampling,
 * and always keeps flagged readings.
 */
function downsample(points: SeriesPoint[]): SeriesPoint[] {
  if (points.length <= MAX_POINTS) return points;
  const keep = new Map<number, SeriesPoint>();
  for (const p of points) if (p.f !== null && p.f !== undefined) keep.set(p.i, p);
  for (const p of reduce(points)) keep.set(p.i, p);
  return [...keep.values()].sort((a, b) => a.i - b.i);
}

function reduce(points: SeriesPoint[]): SeriesPoint[] {
  const size = Math.ceil(points.length / (MAX_POINTS / 2));
  const out: SeriesPoint[] = [];
  for (let k = 0; k < points.length; k += size) {
    const bucket = points.slice(k, k + size).filter((p) => p.v !== null);
    if (!bucket.length) {
      out.push({ ...points[k], v: null });
      continue;
    }
    let lo = bucket[0];
    let hi = bucket[0];
    for (const p of bucket) {
      if (p.v! < lo.v!) lo = p;
      if (p.v! > hi.v!) hi = p;
    }
    out.push(...(lo.i <= hi.i ? [lo, hi] : [hi, lo]));
  }
  return out;
}

interface Props {
  summary: DatasetSummary;
  title: string;
  subtitle?: string;
  points: SeriesPoint[];
  decimals: number;
  unit: string;
  bands?: Array<{ y1: number; y2: number; fill: string; opacity: number }>;
  lines?: Array<{ y: number; stroke: string; label: string }>;
  fixedDomain?: [number, number];
  color?: string;
  height?: number;
  onSeek: (t: number) => void;
}

/**
 * The whole dataset is drawn once; the playback cursor is an overlay positioned by
 * fraction of the time range, so moving it does not redraw thousands of points.
 */
export const ReplayChart = memo(function ReplayChart(props: Props) {
  const { summary, points, decimals, unit, bands = [], lines = [], fixedDomain, color = '#60a5fa', height = 170, onSeek } = props;
  const data = useMemo(() => downsample(points), [points]);
  const domain = useMemo<[number, number]>(() => {
    if (fixedDomain) return fixedDomain;
    const vals = points.map((p) => p.v).filter((v): v is number => v !== null);
    for (const l of lines) vals.push(l.y);
    if (!vals.length) return [0, 1];
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
    return [lo - pad, hi + pad];
  }, [points, lines, fixedDomain]);
  const xDomain: [number, number] = points.length ? [points[0].t, points[points.length - 1].t] : [0, 1];
  const fmt = (v: number) => v.toFixed(Math.min(decimals, Math.abs(v) >= 100 ? 0 : 3));

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={data}
          margin={MARGIN}
          onClick={(e) => {
            if (e && typeof e.activeLabel === 'number') onSeek(e.activeLabel);
            else if (e?.activeLabel !== undefined) onSeek(Number(e.activeLabel));
          }}
          style={{ cursor: 'crosshair' }}
        >
          <CartesianGrid stroke="#13233f" vertical={false} />
          <XAxis dataKey="t" type="number" domain={xDomain} allowDataOverflow stroke="#475569" tick={{ fontSize: 10 }} minTickGap={50}
            height={X_HEIGHT} tickFormatter={(v: number) => axisTime(summary, v, xDomain[1] - xDomain[0])} />
          <YAxis domain={domain} stroke="#475569" tick={{ fontSize: 10 }} width={Y_WIDTH} tickFormatter={fmt} allowDataOverflow />
          {bands.map((b) => <ReferenceArea key={`${b.y1}-${b.y2}`} y1={b.y1} y2={b.y2} fill={b.fill} fillOpacity={b.opacity} strokeOpacity={0} ifOverflow="hidden" />)}
          {lines.map((l) => (
            <ReferenceLine key={l.label} y={l.y} stroke={l.stroke} strokeDasharray="4 4" ifOverflow="hidden"
              label={{ value: l.label, fill: l.stroke, fontSize: 10, position: 'insideTopRight' }} />
          ))}
          <Tooltip
            contentStyle={{ background: '#0a1427', border: '1px solid #1c3053', borderRadius: 10, fontSize: 12 }}
            labelFormatter={(v) => axisTime(summary, Number(v), xDomain[1] - xDomain[0])}
            formatter={(v, name) => (name === 'flag' ? [v === null || v === undefined ? '' : 'flagged', 'Anomaly'] : [v === null || v === undefined ? '—' : `${fmt(Number(v))} ${unit}`, props.title])}
          />
          <Line dataKey="v" stroke={color} strokeWidth={1.3} dot={false} isAnimationActive={false} connectNulls={false} name="value" />
          <Line dataKey="f" stroke="none" isAnimationActive={false} name="flag" legendType="none" activeDot={false}
            dot={{ r: 2.2, fill: '#f97316', stroke: 'none' }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

/** Vertical playback cursor drawn over a ReplayChart. */
export function ChartCursor({ frac }: { frac: number }) {
  return (
    <div
      className="pointer-events-none absolute w-px bg-white/80 shadow-[0_0_6px_#fff]"
      style={{ left: `calc(${MARGIN.left + Y_WIDTH}px + (100% - ${MARGIN.left + Y_WIDTH + MARGIN.right}px) * ${Math.min(1, Math.max(0, frac))})`, top: MARGIN.top, bottom: X_HEIGHT }}
      aria-hidden
    />
  );
}
