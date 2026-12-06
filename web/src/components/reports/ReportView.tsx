import { useState } from 'react';
import { Download } from 'lucide-react';
import type { MaintenanceReport } from '@dt/shared';
import { HEALTH_META } from '../../lib/health';
import { dateTime, downloadReportPdf, errorText } from '../../lib/maintenance';
import { ModeBadge } from '../ai/AnswerCard';
import { ErrorLine, PriorityChip, SeverityChip, SourceChip } from '../maintenance/Bits';
import { DataModeBadge } from '../ui/badges';

const KPI_COLOR: Record<string, string> = { normal: 'text-ok', warning: 'text-warn', critical: 'text-crit', unknown: 'text-slate-500' };

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 mt-5 border-b border-ink-700 pb-1 panel-title text-accent/90">{children}</h3>;
}

export function ReportView({ report: r }: { report: MaintenanceReport }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const health = HEALTH_META[(r.health.status as keyof typeof HEALTH_META) ?? 'unavailable'] ?? HEALTH_META.unavailable;

  const pdf = async () => {
    setBusy(true);
    setError(null);
    try {
      await downloadReportPdf(r.id, r.machineId);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-sm text-slate-300">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs text-accent">{r.id}</div>
          <h2 className="text-lg font-semibold text-white">{r.title}</h2>
          <div className="text-xs text-slate-500">Generated {dateTime(r.createdAt)} by {r.createdBy}</div>
        </div>
        <button className="btn-primary" onClick={pdf} disabled={busy}><Download size={15} /> {busy ? 'Preparing…' : 'Download PDF'}</button>
      </div>
      <ErrorLine error={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        <DataModeBadge mode={r.dataSource.mode} long />
        <ModeBadge mode={r.mode} model={r.model} />
        <PriorityChip level={r.priority.level} score={r.priority.score} />
        <span className={`chip ${health.className}`}>Health {r.health.score ?? '—'}/100</span>
      </div>

      <H>Machine</H>
      <p><span className="font-mono text-white">{r.machineId}</span> {r.machineName} · <span className="capitalize">{r.machineType}</span> · {r.area}</p>

      <H>Data source and period</H>
      <p>{r.dataSource.description}</p>
      <p className="mt-1 text-xs text-slate-500">Period: {r.dataSource.period}</p>

      {r.narrative && (
        <>
          <H>Summary</H>
          <div className="space-y-2">{r.narrative.split(/\n\n+/).map((p, i) => <p key={i} className={/^\d+\. /.test(p) ? 'font-mono text-xs' : ''}>{p}</p>)}</div>
        </>
      )}

      <H>Health score</H>
      <p>{r.health.score ?? '—'}/100 ({r.health.status}). Documented formula of this project; not a validated measure of remaining life.</p>
      {r.health.components.length > 0 && (
        <ul className="mt-1 text-xs text-slate-400">{r.health.components.map((c, i) => <li key={i}>• {c.label}: −{c.penalty} ({c.reason})</li>)}</ul>
      )}

      <H>Key performance indicators</H>
      <div className="overflow-x-auto rounded-xl border border-ink-600">
        <table className="w-full text-left text-xs">
          <thead className="bg-ink-900/70 text-slate-500"><tr><th className="px-3 py-2">Sensor</th><th className="px-3 py-2">Value</th><th className="px-3 py-2">Normal range / limits</th><th className="px-3 py-2">Status</th></tr></thead>
          <tbody>
            {r.kpis.map((k) => (
              <tr key={k.label} className="border-t border-ink-700">
                <td className="px-3 py-1.5">{k.label}</td>
                <td className="px-3 py-1.5 font-mono text-white">{k.value}</td>
                <td className="px-3 py-1.5 text-slate-400">{k.normal}</td>
                <td className={`px-3 py-1.5 capitalize ${KPI_COLOR[k.status]}`}>{k.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <H>Detected anomalies</H>
      {r.anomalies.length ? (
        <ul className="space-y-1 text-xs">
          {r.anomalies.map((a, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <SeverityChip severity={a.severity as 'warning' | 'critical'} />
              <span className="font-mono text-slate-500">{/T\d/.test(a.when) ? dateTime(a.when) : a.when}</span>
              <span className="text-slate-300">{a.sensor} · {a.detector}: {a.message}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-slate-500">No anomaly flags in the period.</p>}
      <p className="mt-1 text-[11px] text-slate-500">Anomalies are statistical flags, not confirmed faults.</p>

      <H>Evidence</H>
      {r.evidence.length ? (
        <ul className="space-y-1 text-xs">
          {r.evidence.map((e, i) => (
            <li key={i} className="flex gap-2"><SourceChip source={e.source} /><span>{e.label}: <span className="font-mono text-white">{e.value}</span> <span className="text-slate-500">{e.reference}{e.when ? ` · ${e.when}` : ''}</span></span></li>
          ))}
        </ul>
      ) : <p className="text-xs text-slate-500">No evidence items beyond the values above.</p>}

      <H>Possible causes (not confirmed)</H>
      {r.possibleCauses.length ? <ul className="space-y-0.5">{r.possibleCauses.map((c, i) => <li key={i}>• {c.cause} <span className="text-xs text-slate-500">: {c.basis}</span></li>)}</ul> : <p className="text-xs text-slate-500">No symptoms requiring an explanation.</p>}

      <H>Maintenance priority</H>
      <ul className="text-xs text-slate-400">{r.priority.reasons.map((x, i) => <li key={i}>• {x}</li>)}</ul>

      <H>Recommended actions</H>
      <ul className="space-y-1">{r.actions.map((a, i) => <li key={i} className="flex items-center gap-2"><PriorityChip level={a.priority} /><span>{a.action}</span><span className="text-[11px] capitalize text-slate-500">{a.type}</span></li>)}</ul>

      <H>Limitations</H>
      <ul className="space-y-0.5 text-xs text-slate-400">{r.limitations.map((l, i) => <li key={i}>• {l}</li>)}</ul>
    </div>
  );
}
