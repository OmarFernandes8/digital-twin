import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, FileText, Lock, Megaphone, RefreshCw, SendHorizonal } from 'lucide-react';
import { can, ROLE_LABELS, PERMISSIONS, type AiAnswer, type Alert, type MachineConfig, type MaintenanceReport, type MaintenanceTask, type Permission, type PriorityEntry, type ReportSummary } from '@dt/shared';
import { useRole } from '../../store/auth';
import { useLive } from '../../store/live';
import { dateTime, errorText, mx } from '../../lib/maintenance';
import { AnswerCard, ModeBadge } from '../ai/AnswerCard';
import { ReportView } from '../reports/ReportView';
import { AlertStatusChip, Empty, ErrorLine, Modal, PriorityChip, SeverityChip, TaskStatusChip } from './Bits';
import { TaskForm, type TaskDraft } from './TaskForm';
import { DataModeBadge } from '../ui/badges';

function Locked({ permission, what }: { permission: Permission; what: string }) {
  const role = useRole();
  const who = (PERMISSIONS[permission] as readonly string[]).map((r) => ROLE_LABELS[r as keyof typeof ROLE_LABELS]).join(', ');
  return (
    <div className="panel flex flex-wrap items-center gap-3 p-4 text-sm text-slate-400">
      <Lock size={16} className="text-slate-500" />
      <span className="flex-1">{what} is available to: {who}.</span>
      {role === 'visitor' ? <Link to="/login" className="btn-ghost py-1.5 text-xs">Sign in</Link> : <Link to="/ai" className="text-xs text-accent hover:underline">See example analyses in the AI Center</Link>}
    </div>
  );
}

/** Automatic analysis of one machine, with follow-up questions in its context. */
export function MachineAiPanel({ machine }: { machine: MachineConfig }) {
  const role = useRole();
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [report, setReport] = useState<MaintenanceReport | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const allowed = can(role, 'ai:use');

  const run = useCallback(async (q: string) => {
    setBusy(true);
    setError(null);
    try { setAnswer(await mx.ask(q, machine.id)); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }, [machine.id]);
  useEffect(() => {
    setAnswer(null);
    if (allowed) void run(`Analyse the current condition of ${machine.id} and recommend maintenance actions`);
  }, [allowed, machine.id, run]);

  if (!allowed) return <Locked permission="ai:use" what="Agentic AI analysis" />;
  return (
    <div className="space-y-4">
      <form className="panel flex flex-wrap items-center gap-2 p-3" onSubmit={(e) => { e.preventDefault(); if (question.trim().length >= 3) { void run(question.trim()); setQuestion(''); } }}>
        <Bot size={16} className="text-accent" />
        <input className="input min-w-0 flex-1 py-1.5" placeholder={`Ask about ${machine.id}, e.g. "Is it overheating?"`} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} disabled={busy} aria-label="Question about this machine" />
        <button className="btn-primary py-1.5" disabled={busy || question.trim().length < 3} aria-label="Ask"><SendHorizonal size={15} /></button>
        <button type="button" className="btn-ghost py-1.5 text-xs" disabled={busy} onClick={() => run(`Analyse the current condition of ${machine.id} and recommend maintenance actions`)}><RefreshCw size={13} /> Re-run analysis</button>
      </form>
      <ErrorLine error={error} />
      {notice && <p className="rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-xs text-green-200" role="status">{notice}</p>}
      {busy && <div className="panel p-4 text-sm text-slate-400" role="status">Retrieving {machine.id}’s data and analysing it…</div>}
      {answer && !busy && (
        <AnswerCard
          answer={answer}
          onCreateTask={setDraft}
          reportBusy={reportBusy}
          onReport={async (id, answerId) => {
            setReportBusy(true);
            try { const r = await mx.createReport({ machineId: id, answerId }); setReport(r); setAnswer({ ...answer, reportId: r.id }); } catch (e) { setError(errorText(e)); } finally { setReportBusy(false); }
          }}
        />
      )}
      {draft && <TaskForm draft={draft} onClose={() => setDraft(null)} onCreated={(t) => { setDraft(null); setNotice(`Task ${t.id} created. See the Maintenance tab.`); }} />}
      {report && <Modal title="Maintenance report" onClose={() => setReport(null)} wide><ReportView report={report} /></Modal>}
    </div>
  );
}

/** Priority, alerts, tasks and reports of one machine. */
export function MachineMaintenancePanel({ machine }: { machine: MachineConfig }) {
  const role = useRole();
  const changedAt = useLive((s) => s.alerts.changedAt);
  const [priority, setPriority] = useState<PriorityEntry | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [tasks, setTasks] = useState<MaintenanceTask[]>([]);
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [open, setOpen] = useState<MaintenanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [problem, setProblem] = useState('');
  const [severity, setSeverity] = useState<'warning' | 'critical'>('warning');
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const canAlerts = can(role, 'alerts:view');
  const canTasks = can(role, 'maintenance:manage');
  const canReports = can(role, 'ai:use');

  const load = useCallback(async () => {
    try {
      if (canAlerts) {
        const [p, a] = await Promise.all([mx.priorities(), mx.alerts({ machineId: machine.id })]);
        setPriority(p.ranking.find((x) => x.machineId === machine.id) ?? null);
        setAlerts(a.slice(0, 15));
      }
      if (canTasks) setTasks(await mx.tasks({ machineId: machine.id }));
      if (canReports) setReports(await mx.reports(machine.id));
    } catch (e) { setError(errorText(e)); }
  }, [machine.id, canAlerts, canTasks, canReports]);
  useEffect(() => { void load(); }, [load, changedAt]);

  if (!canAlerts) return <Locked permission="alerts:view" what="Maintenance information" />;
  const newReport = async () => {
    setBusy(true);
    try { setOpen(await mx.createReport({ machineId: machine.id })); void load(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <ErrorLine error={error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-4">
          <div className="panel-title">Inspection priority</div>
          {priority ? (
            <div className="mt-2 space-y-2 text-sm">
              <div className="flex items-center gap-2"><PriorityChip level={priority.level} score={priority.score} /><span className="text-xs text-slate-400">Rank {priority.rank} on the site</span></div>
              <ul className="text-xs text-slate-400">{priority.reasons.map((r) => <li key={r}>• {r}</li>)}</ul>
              <Link to="/maintenance?tab=priorities" className="text-xs text-accent hover:underline">Site ranking and scoring rules</Link>
            </div>
          ) : <p className="mt-2 text-xs text-slate-500">Loading…</p>}
        </div>
        <div className="panel space-y-2 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="panel-title flex-1">Actions</div>
            {can(role, 'problems:report') && <button className="btn-ghost py-1.5 text-xs" onClick={() => setReporting((v) => !v)}><Megaphone size={13} /> Report a problem</button>}
            {canTasks && <button className="btn-ghost py-1.5 text-xs" onClick={() => setDraft({ machineId: machine.id })}>New task</button>}
            {canReports && <button className="btn-primary py-1.5 text-xs" disabled={busy} onClick={newReport}><FileText size={13} /> {busy ? 'Writing…' : 'Generate report'}</button>}
          </div>
          {reporting && (
            <form className="space-y-2" onSubmit={async (e) => {
              e.preventDefault();
              try { await mx.reportProblem(machine.id, problem, severity); setProblem(''); setReporting(false); void load(); } catch (err) { setError(errorText(err)); }
            }}>
              <textarea className="input min-h-16 text-sm" required maxLength={2000} placeholder="What did you observe?" value={problem} onChange={(e) => setProblem(e.target.value)} aria-label="Problem description" />
              <div className="flex gap-2">
                <select className="input w-auto py-1.5 text-xs" value={severity} onChange={(e) => setSeverity(e.target.value as 'warning' | 'critical')} aria-label="Severity"><option value="warning">Warning</option><option value="critical">Critical</option></select>
                <button className="btn-primary py-1.5 text-xs" disabled={!problem.trim()}>Send to maintenance</button>
              </div>
            </form>
          )}
          <p className="text-xs text-slate-500">Reports summarise the live (simulated) data with evidence, possible causes, priority and actions, and can be downloaded as PDF.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <div className="panel-title mb-2">Alerts for {machine.id}</div>
          {!alerts.length ? <Empty>No alerts.</Empty> : (
            <ul className="space-y-1.5">
              {alerts.map((a) => (
                <li key={a.id}>
                  <Link to={`/maintenance?tab=alerts&alert=${a.id}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-ink-700 bg-ink-900/50 px-3 py-2 text-xs hover:border-accent/50">
                    <SeverityChip severity={a.severity} /><span className="min-w-0 flex-1 truncate text-slate-200">{a.title}</span><AlertStatusChip status={a.status} /><span className="font-mono text-slate-500">{dateTime(a.lastSeenAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {canTasks ? (
          <div className="panel p-4">
            <div className="panel-title mb-2">Maintenance tasks and inspections</div>
            {!tasks.length ? <Empty>No tasks for this machine.</Empty> : (
              <ul className="space-y-1.5">
                {tasks.map((t) => (
                  <li key={t.id} className="rounded-lg border border-ink-700 bg-ink-900/50 px-3 py-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2"><TaskStatusChip status={t.status} /><PriorityChip level={t.priority} /><span className="min-w-0 flex-1 truncate text-slate-200">{t.title}</span></div>
                    {t.findings && <div className="mt-1 text-slate-400">Findings: {t.findings}</div>}
                  </li>
                ))}
              </ul>
            )}
            <Link to="/maintenance?tab=tasks" className="mt-2 block text-xs text-accent hover:underline">Manage tasks in the Maintenance Center</Link>
          </div>
        ) : <Locked permission="maintenance:manage" what="Task management" />}
      </div>

      {canReports && (
        <div className="panel p-4">
          <div className="panel-title mb-2">Report history</div>
          {!reports.length ? <Empty>No reports for this machine yet.</Empty> : (
            <ul className="space-y-1.5">
              {reports.map((r) => (
                <li key={r.id}>
                  <button className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-ink-700 bg-ink-900/50 px-3 py-2 text-left text-xs hover:border-accent/50" onClick={() => mx.report(r.id).then(setOpen).catch((e) => setError(errorText(e)))}>
                    <FileText size={13} className="text-accent" /><span className="font-mono text-slate-400">{r.id}</span><span className="flex-1 text-slate-300">{dateTime(r.createdAt)} · {r.createdBy}</span>
                    <DataModeBadge mode={r.source} /><ModeBadge mode={r.mode} model={null} /><PriorityChip level={r.priority} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {draft && <TaskForm draft={draft} onClose={() => setDraft(null)} onCreated={() => { setDraft(null); void load(); }} />}
      {open && <Modal title="Maintenance report" onClose={() => setOpen(null)} wide><ReportView report={open} /></Modal>}
    </div>
  );
}
