import { useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { DETECTOR_LABELS, type DetectorId, type HealthStatus, type MachineConfig } from '@dt/shared';
import { HEALTH_META, HEALTH_METHOD } from '../../lib/health';

interface Finding {
  detector: string;
  sensorKey: string;
  severity: 'warning' | 'critical';
  message: string;
}
interface Component {
  key: string;
  label: string;
  penalty: number;
  reason: string;
}

export function HealthBadge({ score, status, compact = false }: { score: number | null | undefined; status: HealthStatus | undefined; compact?: boolean }) {
  const meta = HEALTH_META[status ?? 'unavailable'];
  return (
    <span className={`chip ${meta.className}`} title={status === 'unavailable' || !status ? 'Not scored: health is calculated only while a machine is running with data' : `Health score: ${meta.label}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {compact ? (score ?? '—') : `Health ${score ?? '—'}${score !== null && score !== undefined ? '/100' : ''}`}
    </span>
  );
}

/** Circular score gauge. */
export function HealthGauge({ score, status, size = 112 }: { score: number | null; status: HealthStatus; size?: number }) {
  const meta = HEALTH_META[status];
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = score === null ? 0 : score / 100;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`Health score ${score ?? 'unavailable'} of 100, ${meta.label}`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#23272c" strokeWidth="8" />
      <circle cx="50" cy="50" r={r} fill="none" stroke={meta.hex} strokeWidth="8" strokeLinecap="round"
        strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 50 50)" style={{ transition: 'stroke-dasharray 0.4s, stroke 0.4s' }} />
      <text x="50" y="49" textAnchor="middle" fontSize="26" fontWeight="600" fill="#fff" fontFamily="ui-monospace, monospace">{score ?? '—'}</text>
      <text x="50" y="66" textAnchor="middle" fontSize="10" fill={meta.hex}>{meta.label}</text>
    </svg>
  );
}

export function FindingList({ findings, machine, empty = 'No anomaly flags on this reading.' }: { findings: Finding[]; machine: MachineConfig; empty?: string }) {
  if (!findings.length) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-2">
      {findings.map((f, i) => {
        const sensor = machine.sensors.find((s) => s.key === f.sensorKey);
        return (
          <li key={i} className="rounded-lg border bg-ink-900/60 p-2.5 text-xs" style={{ borderColor: f.severity === 'critical' ? '#ff2e6380' : '#ff6b1a80' }}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip ${f.severity === 'critical' ? 'border-crit/50 bg-crit/10 text-red-300' : 'border-warn/50 bg-warn/10 text-warn'}`}>{f.severity}</span>
              <span className="font-medium text-white">{sensor?.label ?? f.sensorKey}</span>
              <span className="text-slate-500">· {DETECTOR_LABELS[f.detector as DetectorId] ?? f.detector}</span>
            </div>
            <p className="mt-1 text-slate-300">{f.message}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function HealthMethod() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-ink-600 bg-ink-900/60 text-xs">
      <button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-slate-300" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="flex items-center gap-1.5"><Info size={13} className="text-accent" /> How the health score is calculated</span>
        <ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-ink-600 px-3 py-2 text-slate-400">
          <ol className="list-decimal space-y-1 pl-4">{HEALTH_METHOD.map((m) => <li key={m}>{m}</li>)}</ol>
          <p className="mt-2 text-slate-500">
            The score is a documented engineering heuristic for prioritising attention. Its weights were chosen for this project, not
            fitted to failure records, and it is not a validated prediction of remaining life or failure.
          </p>
        </div>
      )}
    </div>
  );
}

interface CardProps {
  title: string;
  machine: MachineConfig;
  score: number | null;
  status: HealthStatus;
  anomalyRate: number;
  rateLabel: string;
  components: Component[];
  findings: Finding[];
  footer?: React.ReactNode;
}

/** Health score with the penalties that make it up and the findings on the current reading. */
export function HealthCard({ title, machine, score, status, anomalyRate, rateLabel, components, findings, footer }: CardProps) {
  return (
    <div className="panel space-y-3 p-4">
      <div className="panel-title">{title}</div>
      <div className="flex items-center gap-4">
        <HealthGauge score={score} status={status} />
        <div className="min-w-0 flex-1 text-sm">
          <div className="text-slate-400">Anomaly rate</div>
          <div className="font-mono text-lg text-white">{(anomalyRate * 100).toFixed(1)}%</div>
          <div className="text-[11px] text-slate-500">{rateLabel}</div>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-slate-400">What lowers the score</div>
        {score === null ? (
          <p className="text-sm text-slate-500">No reading to assess (machine offline or no data).</p>
        ) : components.length ? (
          <ul className="space-y-1 text-xs">
            {components.map((c) => (
              <li key={c.key} className="flex items-baseline justify-between gap-3 rounded-md bg-ink-900/60 px-2 py-1">
                <span className="min-w-0"><span className="text-slate-200">{c.label}</span> <span className="text-slate-500">· {c.reason}</span></span>
                <span className="shrink-0 font-mono text-red-300">−{c.penalty.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">Nothing: all assessed sensors are inside their normal bands.</p>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-slate-400">Anomaly flags on this reading</div>
        <FindingList findings={findings} machine={machine} />
      </div>
      <HealthMethod />
      {footer}
    </div>
  );
}
