import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ClipboardList, FileText, History, ListOrdered, Megaphone, Plus, RefreshCw, Wrench } from 'lucide-react';
import { can, type Alert, type AlertStatus, type MaintenanceReport, type MaintenanceTask, type Note, type PriorityEntry, type ReportSummary, type TaskStatus } from '@dt/shared';
import { useRole } from '../store/auth';
import { useLive } from '../store/live';
import { useSite } from '../store/site';
import { RequirePermission } from '../components/ui/RequirePermission';
import { dateTime, errorText, mx, PRIORITY_STYLE } from '../lib/maintenance';
import {
  AlertStatusChip, Empty, ErrorLine, Modal, PriorityChip, ScenarioChip, SeverityChip, staffName, TaskStatusChip, useStaff,
} from '../components/maintenance/Bits';
import { TaskForm, type TaskDraft } from '../components/maintenance/TaskForm';
import { ReportView } from '../components/reports/ReportView';
import { ModeBadge } from '../components/ai/AnswerCard';
import { DataModeBadge } from '../components/ui/badges';
import { HealthBadge } from '../components/health/HealthBits';

type Tab = 'priorities' | 'alerts' | 'tasks' | 'inspections' | 'reports';
const TABS: Array<{ id: Tab; label: string; icon: typeof Wrench; permission: Parameters<typeof can>[1] }> = [
  { id: 'priorities', label: 'Priorities', icon: ListOrdered, permission: 'alerts:view' },
  { id: 'alerts', label: 'Alerts', icon: AlertTriangle, permission: 'alerts:view' },
  { id: 'tasks', label: 'Tasks', icon: ClipboardList, permission: 'maintenance:manage' },
  { id: 'inspections', label: 'Inspection history', icon: History, permission: 'maintenance:manage' },
  { id: 'reports', label: 'Reports', icon: FileText, permission: 'ai:use' },
];

/* -------------------------------------------------------------- shared bits */

function NotesList({ notes }: { notes: Note[] }) {
  if (!notes.length) return <p className="text-xs text-slate-500">No notes yet.</p>;
  return (
    <ul className="space-y-2">
      {notes.map((n) => (
        <li key={n.id} className="rounded-lg border border-ink-700 bg-ink-900/50 px-3 py-2 text-xs">
          <div className="text-slate-500">{n.authorName} · {dateTime(n.createdAt)}</div>
          <div className="mt-0.5 whitespace-pre-wrap text-slate-200">{n.text}</div>
        </li>
      ))}
    </ul>
  );
}

function NoteForm({ onAdd }: { onAdd: (text: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!text.trim()) return; setBusy(true); try { await onAdd(text.trim()); setText(''); } finally { setBusy(false); } }}>
      <input className="input py-1.5 text-xs" placeholder="Add a note…" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} aria-label="Note" />
      <button className="btn-ghost shrink-0 py-1.5 text-xs" disabled={busy || !text.trim()}>Add note</button>
    </form>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><dt className="text-[11px] uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-0.5 text-sm text-slate-200">{children}</dd></div>
);

/* ------------------------------------------------------------- priorities */

function Priorities() {
  const states = useSite((s) => s.states);
  const health = useLive((s) => s.health);
  const [data, setData] = useState<{ rules: string[]; ranking: PriorityEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changedAt = useLive((s) => s.alerts.changedAt);
  const load = useCallback(() => mx.priorities().then(setData).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [load, changedAt]);

  return (
    <div className="space-y-4">
      <ErrorLine error={error} />
      <div className="panel overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs text-slate-500"><tr className="border-b border-ink-700"><th className="px-4 py-3">#</th><th className="px-4 py-3">Machine</th><th className="px-4 py-3">Priority</th><th className="px-4 py-3">Live health</th><th className="px-4 py-3">Alerts</th><th className="px-4 py-3">Reasons</th></tr></thead>
          <tbody>
            {data?.ranking.map((p) => (
              <tr key={p.machineId} className="border-b border-ink-800 align-top last:border-0">
                <td className="px-4 py-3 font-mono text-slate-500">{p.rank}</td>
                <td className="px-4 py-3">
                  <Link to={`/machines/${p.machineId}`} className="font-mono text-accent hover:underline">{p.machineId}</Link>
                  <div className="mt-1"><ScenarioChip scenario={states[p.machineId]?.scenario} /></div>
                </td>
                <td className="px-4 py-3"><PriorityChip level={p.level} score={p.score} /></td>
                <td className="px-4 py-3"><HealthBadge score={health[p.machineId]?.score ?? p.healthScore} status={health[p.machineId]?.status} compact /></td>
                <td className="px-4 py-3 font-mono text-xs">{p.openAlerts.critical ? <span className="text-red-300">{p.openAlerts.critical} crit</span> : null}{p.openAlerts.critical && p.openAlerts.warning ? ' · ' : ''}{p.openAlerts.warning ? <span className="text-yellow-200">{p.openAlerts.warning} warn</span> : null}{!p.openAlerts.critical && !p.openAlerts.warning && <span className="text-slate-600">—</span>}</td>
                <td className="px-4 py-3 text-xs text-slate-400">{p.reasons.map((r, i) => <div key={i}>{r}</div>)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data && !error && <div className="p-4 text-sm text-slate-500">Loading…</div>}
      </div>
      {data && (
        <div className="panel p-4 text-xs text-slate-400">
          <div className="panel-title mb-2">How the priority score is calculated</div>
          <ul className="space-y-1">{data.rules.map((r) => <li key={r}>• {r}</li>)}</ul>
          <p className="mt-2 text-slate-500">The score ranks where to look first using the evidence the site holds. It is not a failure prediction.</p>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- alerts */

function AlertDetail({ id, onClose, onChanged, onTask }: { id: string; onClose: () => void; onChanged: () => void; onTask: (d: TaskDraft) => void }) {
  const role = useRole();
  const staff = useStaff(can(role, 'maintenance:manage'));
  const [data, setData] = useState<{ alert: Alert; notes: Note[]; task: MaintenanceTask | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => mx.alert(id).then(setData).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try { await fn(); await load(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const a = data?.alert;
  const canAck = can(role, 'alerts:acknowledge');
  const canManage = can(role, 'maintenance:manage');
  return (
    <Modal title={a ? `${a.id} · ${a.title}` : 'Alert'} onClose={onClose} wide>
      {!a ? <div className="text-sm text-slate-500">Loading…</div> : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <SeverityChip severity={a.severity} /><AlertStatusChip status={a.status} />
            <span className={`chip ${a.active ? 'border-crit/40 text-red-300' : 'border-ink-500 text-slate-400'}`}>{a.active ? 'Condition present' : `Condition cleared ${dateTime(a.clearedAt)}`}</span>
            <span className="chip border-ink-500 text-slate-400">{a.source === 'operator' ? 'Operator report' : 'Detected on SIMULATION data'}</span>
          </div>
          <p className="text-slate-200">{a.message}</p>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Machine"><Link to={`/machines/${a.machineId}`} className="font-mono text-accent hover:underline">{a.machineId}</Link></Field>
            <Field label="Category">{a.category}</Field>
            <Field label="First raised">{dateTime(a.createdAt)}</Field>
            <Field label="Last seen">{dateTime(a.lastSeenAt)} · {a.occurrences}×</Field>
            {a.value !== null && <Field label="Value / peak"><span className="font-mono">{a.value.toFixed(2)} / {a.peakValue?.toFixed(2)} {a.unit}</span></Field>}
            <Field label="Assigned to">{staffName(staff, a.assignedTo)}</Field>
            {a.acknowledgedBy && <Field label="Acknowledged">{a.acknowledgedBy} · {dateTime(a.acknowledgedAt)}</Field>}
            {a.resolvedBy && <Field label="Resolved">{a.resolvedBy} · {dateTime(a.resolvedAt)}</Field>}
          </dl>
          <div className="rounded-xl border border-ink-600 bg-ink-900/50 p-3 text-xs">
            <div className="text-slate-500">Triggering evidence</div><div className="text-slate-200">{a.evidence}</div>
            <div className="mt-2 text-slate-500">Suggested action</div><div className="text-slate-200">{a.suggestedAction}</div>
            {a.resolution && <><div className="mt-2 text-slate-500">Resolution</div><div className="text-slate-200">{a.resolution}</div></>}
          </div>
          {data.task && (
            <div className="flex items-center gap-2 text-xs text-slate-400">
              Task <span className="font-mono text-white">{data.task.id}</span> <TaskStatusChip status={data.task.status} /> {data.task.title}
            </div>
          )}
          <ErrorLine error={error} />
          {a.status !== 'resolved' && (
            <div className="flex flex-wrap gap-2">
              {canAck && a.status === 'open' && <button className="btn-primary py-1.5" disabled={busy} onClick={() => act(() => mx.acknowledge(a.id))}>Acknowledge</button>}
              {canManage && !a.taskId && <button className="btn-ghost py-1.5" disabled={busy} onClick={() => onTask({ alertId: a.id, machineId: a.machineId, priority: a.severity === 'critical' ? 'urgent' : 'high' })}><Plus size={14} /> Create task</button>}
              {canManage && (
                <select className="input w-auto py-1.5 text-xs" value={a.assignedTo ?? ''} disabled={busy} aria-label="Assign" onChange={(e) => act(() => mx.assign(a.id, e.target.value || null))}>
                  <option value="">Unassigned</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </div>
          )}
          {canAck && a.status !== 'resolved' && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (resolution.trim()) void act(() => mx.resolve(a.id, resolution.trim())); }}>
              <input className="input py-1.5 text-xs" placeholder="Resolution, e.g. inspected, bearing re-greased" maxLength={2000} value={resolution} onChange={(e) => setResolution(e.target.value)} aria-label="Resolution" />
              <button className="btn-ghost shrink-0 py-1.5 text-xs" disabled={busy || !resolution.trim()}>Resolve</button>
            </form>
          )}
          <div>
            <div className="panel-title mb-2">Notes</div>
            <NotesList notes={data.notes} />
            {canAck && <div className="mt-2"><NoteForm onAdd={async (t) => { await mx.alertNote(a.id, t); await load(); }} /></div>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function ReportProblem({ onClose, onDone }: { onClose: () => void; onDone: (a: Alert) => void }) {
  const machines = useSite((s) => s.machines);
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<'warning' | 'critical'>('warning');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Report a problem" onClose={onClose}>
      <form className="space-y-3 text-sm" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { onDone(await mx.reportProblem(machineId, description, severity)); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
      }}>
        <label className="block"><span className="text-xs text-slate-400">Machine</span>
          <select className="input mt-1" value={machineId} onChange={(e) => setMachineId(e.target.value)}>{machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}</select>
        </label>
        <label className="block"><span className="text-xs text-slate-400">What did you observe?</span>
          <textarea className="input mt-1 min-h-24" required maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. unusual noise from the drive end since the shift started" />
        </label>
        <label className="block"><span className="text-xs text-slate-400">Severity</span>
          <select className="input mt-1" value={severity} onChange={(e) => setSeverity(e.target.value as 'warning' | 'critical')}><option value="warning">Warning</option><option value="critical">Critical</option></select>
        </label>
        <p className="text-xs text-slate-500">This creates an alert for maintenance staff. For danger to people, use the site’s emergency procedures.</p>
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !description.trim()}>Send report</button></div>
      </form>
    </Modal>
  );
}

function Alerts({ initialId }: { initialId: string | null }) {
  const role = useRole();
  const changedAt = useLive((s) => s.alerts.changedAt);
  const [status, setStatus] = useState<AlertStatus | 'unresolved' | ''>('unresolved');
  const [machine, setMachine] = useState('');
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialId);
  const [reporting, setReporting] = useState(false);
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null);
  const machines = useSite((s) => s.machines);
  const load = useCallback(() => mx.alerts({ status: status || undefined, machineId: machine || undefined }).then(setAlerts).catch((e) => setError(errorText(e))), [status, machine]);
  useEffect(() => { void load(); }, [load, changedAt]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value as AlertStatus | 'unresolved' | '')} aria-label="Status filter">
          <option value="unresolved">Unresolved</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option><option value="">All (history)</option>
        </select>
        <select className="input w-auto py-1.5 text-xs" value={machine} onChange={(e) => setMachine(e.target.value)} aria-label="Machine filter">
          <option value="">All machines</option>{machines.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
        </select>
        <button className="btn-ghost py-1.5 text-xs" onClick={() => void load()}><RefreshCw size={13} /> Refresh</button>
        {can(role, 'problems:report') && <button className="btn-ghost ml-auto py-1.5 text-xs" onClick={() => setReporting(true)}><Megaphone size={13} /> Report a problem</button>}
      </div>
      <ErrorLine error={error} />
      {alerts && !alerts.length && <Empty>No alerts match. Simulated faults are injected periodically, so alerts appear within a few minutes.</Empty>}
      <ul className="space-y-2">
        {alerts?.map((a) => (
          <li key={a.id}>
            <button className="panel flex w-full flex-wrap items-center gap-3 p-3 text-left transition hover:border-accent/50" onClick={() => setOpenId(a.id)}>
              <span className={`h-9 w-1 shrink-0 rounded-full ${a.severity === 'critical' ? 'bg-crit' : 'bg-warn'} ${a.active && a.status !== 'resolved' ? '' : 'opacity-40'}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-accent">{a.machineId}</span>
                  <span className="font-medium text-white">{a.title}</span>
                  {!a.active && a.status !== 'resolved' && <span className="text-[11px] text-slate-500">(condition cleared)</span>}
                </div>
                <div className="truncate text-xs text-slate-400">{a.message}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <SeverityChip severity={a.severity} /><AlertStatusChip status={a.status} />
                {a.taskId && <span className="chip border-ink-500 text-slate-400">Task</span>}
                <span className="font-mono">{dateTime(a.lastSeenAt)}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>
      {openId && <AlertDetail id={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} onTask={setTaskDraft} />}
      {reporting && <ReportProblem onClose={() => setReporting(false)} onDone={(a) => { setReporting(false); void load(); setOpenId(a.id); }} />}
      {taskDraft && <TaskForm draft={taskDraft} onClose={() => setTaskDraft(null)} onCreated={() => { setTaskDraft(null); void load(); }} />}
    </div>
  );
}

/* ------------------------------------------------------------------ tasks */

function TaskDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const staff = useStaff();
  const [data, setData] = useState<{ task: MaintenanceTask; notes: Note[]; alert: Alert | null } | null>(null);
  const [findings, setFindings] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => mx.task(id).then((d) => { setData(d); setFindings((f) => f || d.task.findings || ''); }).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  const update = async (patch: Parameters<typeof mx.updateTask>[1]) => {
    setBusy(true);
    setError(null);
    try { await mx.updateTask(id, patch); await load(); onChanged(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const t = data?.task;
  const closed = t?.status === 'completed' || t?.status === 'cancelled';
  return (
    <Modal title={t ? `${t.id} · ${t.title}` : 'Task'} onClose={onClose} wide>
      {!t ? <div className="text-sm text-slate-500">Loading…</div> : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2"><TaskStatusChip status={t.status} /><PriorityChip level={t.priority} /><span className="chip border-ink-500 capitalize text-slate-300">{t.type}</span><span className="chip border-ink-500 text-slate-400">{t.origin === 'ai' ? 'From AI recommendation' : t.origin === 'alert' ? 'From alert' : 'Manual'}</span></div>
          {t.description && <p className="whitespace-pre-wrap text-slate-300">{t.description}</p>}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Machine"><Link to={`/machines/${t.machineId}`} className="font-mono text-accent hover:underline">{t.machineId}</Link></Field>
            <Field label="Created">{t.createdBy} · {dateTime(t.createdAt)}</Field>
            <Field label="Due">{t.dueDate ?? '—'}</Field>
            {t.startedAt && <Field label="Started">{dateTime(t.startedAt)}</Field>}
            {t.completedAt && <Field label="Completed">{t.completedBy} · {dateTime(t.completedAt)}</Field>}
            {data.alert && <Field label="Linked alert"><span className="font-mono">{data.alert.id}</span> <AlertStatusChip status={data.alert.status} /></Field>}
          </dl>
          {!closed && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-xs text-slate-400">Assigned to</span>
                <select className="input mt-1 py-1.5" value={t.assigneeId ?? ''} disabled={busy} onChange={(e) => update({ assigneeId: e.target.value || null })}>
                  <option value="">Unassigned</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="block"><span className="text-xs text-slate-400">Priority</span>
                <select className="input mt-1 py-1.5" value={t.priority} disabled={busy} onChange={(e) => update({ priority: e.target.value as MaintenanceTask['priority'] })}>
                  {Object.entries(PRIORITY_STYLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
            </div>
          )}
          {closed && !t.assigneeId ? null : <p className="text-xs text-slate-500">Assignee: {staffName(staff, t.assigneeId)}</p>}
          <label className="block"><span className="text-xs text-slate-400">Inspection findings {t.status !== 'completed' && '(required to complete)'}</span>
            <textarea className="input mt-1 min-h-20" maxLength={4000} value={findings} disabled={closed} onChange={(e) => setFindings(e.target.value)} placeholder="What was found and what was done" />
          </label>
          <ErrorLine error={error} />
          {!closed && (
            <div className="flex flex-wrap gap-2">
              {t.status === 'open' && <button className="btn-ghost py-1.5" disabled={busy} onClick={() => update({ status: 'in_progress' })}>Start work</button>}
              <button className="btn-ghost py-1.5" disabled={busy || !findings.trim() || findings === t.findings} onClick={() => update({ findings: findings.trim() })}>Save findings</button>
              <button className="btn-primary py-1.5" disabled={busy || !findings.trim()} onClick={() => update({ status: 'completed', findings: findings.trim() })}>Complete task</button>
              <button className="btn-ghost ml-auto py-1.5 text-xs" disabled={busy} onClick={() => update({ status: 'cancelled' })}>Cancel task</button>
            </div>
          )}
          <div>
            <div className="panel-title mb-2">Notes</div>
            <NotesList notes={data.notes} />
            <div className="mt-2"><NoteForm onAdd={async (text) => { await mx.taskNote(t.id, text); await load(); }} /></div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function TaskTable({ tasks, staff, onOpen }: { tasks: MaintenanceTask[]; staff: ReturnType<typeof useStaff>; onOpen: (id: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="panel overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs text-slate-500"><tr className="border-b border-ink-700"><th className="px-4 py-3">Task</th><th className="px-4 py-3">Machine</th><th className="px-4 py-3">Priority</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Assignee</th><th className="px-4 py-3">Due</th></tr></thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id} className="cursor-pointer border-b border-ink-800 last:border-0 hover:bg-ink-800/50" onClick={() => onOpen(t.id)}>
              <td className="px-4 py-2.5"><div className="font-mono text-[11px] text-slate-500">{t.id}</div><div className="text-slate-200">{t.title}</div></td>
              <td className="px-4 py-2.5 font-mono text-accent">{t.machineId}</td>
              <td className="px-4 py-2.5"><PriorityChip level={t.priority} /></td>
              <td className="px-4 py-2.5"><TaskStatusChip status={t.status} /></td>
              <td className="px-4 py-2.5 text-xs text-slate-300">{staffName(staff, t.assigneeId)}</td>
              <td className={`px-4 py-2.5 font-mono text-xs ${t.dueDate && t.dueDate < today && (t.status === 'open' || t.status === 'in_progress') ? 'text-red-300' : 'text-slate-400'}`}>{t.dueDate ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Tasks({ history = false }: { history?: boolean }) {
  const staff = useStaff();
  const [filter, setFilter] = useState<TaskStatus | 'active' | ''>(history ? 'completed' : 'active');
  const [tasks, setTasks] = useState<MaintenanceTask[] | null>(null);
  const [all, setAll] = useState<MaintenanceTask[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const load = useCallback(async () => {
    try {
      const [list, everything] = await Promise.all([mx.tasks({ status: filter || undefined }), mx.tasks()]);
      setTasks(history ? list.filter((t) => t.type === 'inspection' || t.findings) : list);
      setAll(everything);
    } catch (e) { setError(errorText(e)); }
  }, [filter, history]);
  useEffect(() => { void load(); }, [load]);

  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
  const stats = useMemo(() => ({
    open: all.filter((t) => t.status === 'open').length,
    progress: all.filter((t) => t.status === 'in_progress').length,
    overdue: all.filter((t) => (t.status === 'open' || t.status === 'in_progress') && t.dueDate && t.dueDate < today).length,
    done: all.filter((t) => t.status === 'completed' && t.completedAt && t.completedAt > weekAgo).length,
    pendingInspections: all.filter((t) => t.type === 'inspection' && (t.status === 'open' || t.status === 'in_progress')).length,
  }), [all, today, weekAgo]);
  const byAssignee = useMemo(() => {
    const m = new Map<string, { active: number; done: number }>();
    for (const t of all) {
      const k = t.assigneeId ?? '';
      const v = m.get(k) ?? { active: 0, done: 0 };
      if (t.status === 'completed') v.done++; else if (t.status !== 'cancelled') v.active++;
      m.set(k, v);
    }
    return [...m.entries()];
  }, [all]);

  return (
    <div className="space-y-4">
      {!history && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[['Open', stats.open], ['In progress', stats.progress], ['Overdue', stats.overdue], ['Pending inspections', stats.pendingInspections], ['Completed (7 days)', stats.done]].map(([label, v]) => (
            <div key={label as string} className="panel p-3"><div className="panel-title">{label}</div><div className={`mt-1 font-mono text-2xl ${label === 'Overdue' && Number(v) > 0 ? 'text-red-300' : 'text-white'}`}>{v}</div></div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto py-1.5 text-xs" value={filter} onChange={(e) => setFilter(e.target.value as TaskStatus | 'active' | '')} aria-label="Task status filter">
          {history ? (<><option value="completed">Completed</option><option value="">All</option></>) : (<><option value="active">Open and in progress</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="">All</option></>)}
        </select>
        {!history && <button className="btn-primary ml-auto py-1.5 text-xs" onClick={() => setCreating(true)}><Plus size={14} /> New task</button>}
      </div>
      <ErrorLine error={error} />
      {tasks && !tasks.length && <Empty>{history ? 'No completed inspections yet. Completing a task with findings records it here.' : 'No tasks. Create one, or create tasks from alerts and AI recommendations.'}</Empty>}
      {tasks && tasks.length > 0 && <TaskTable tasks={tasks} staff={staff} onOpen={setOpenId} />}
      {history && tasks && tasks.some((t) => t.findings) && (
        <div className="space-y-2">
          {tasks.filter((t) => t.findings).slice(0, 20).map((t) => (
            <div key={t.id} className="panel p-3 text-xs"><span className="font-mono text-accent">{t.machineId}</span> · {dateTime(t.completedAt ?? t.updatedAt)} · {t.completedBy ?? staffName(staff, t.assigneeId)}<div className="mt-1 text-slate-300">{t.findings}</div></div>
          ))}
        </div>
      )}
      {!history && byAssignee.length > 0 && (
        <div className="panel p-4">
          <div className="panel-title mb-2">Workload by person (supervisor view)</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {byAssignee.map(([id, v]) => <div key={id} className="flex justify-between rounded-lg border border-ink-700 px-3 py-2 text-xs"><span>{staffName(staff, id || null)}</span><span className="font-mono text-slate-400">{v.active} active · {v.done} done</span></div>)}
          </div>
        </div>
      )}
      {openId && <TaskDetail id={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />}
      {creating && <TaskForm draft={{}} onClose={() => setCreating(false)} onCreated={(t) => { setCreating(false); void load(); setOpenId(t.id); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------- reports */

function Reports() {
  const machines = useSite((s) => s.machines);
  const [list, setList] = useState<ReportSummary[] | null>(null);
  const [open, setOpen] = useState<MaintenanceReport | null>(null);
  const [machineId, setMachineId] = useState(machines[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => mx.reports().then(setList).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!machineId && machines[0]) setMachineId(machines[0].id); }, [machines, machineId]);
  const generate = async () => {
    setBusy(true);
    setError(null);
    try { setOpen(await mx.createReport({ machineId })); void load(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <div className="panel flex flex-wrap items-center gap-2 p-3 text-sm">
        <span className="text-slate-400">New report on live data for</span>
        <select className="input w-auto py-1.5 text-xs" value={machineId} onChange={(e) => setMachineId(e.target.value)} aria-label="Machine for report">
          {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
        </select>
        <button className="btn-primary py-1.5 text-xs" disabled={busy || !machineId} onClick={generate}><FileText size={14} /> {busy ? 'Writing…' : 'Generate'}</button>
        <span className="text-xs text-slate-500">Reports on recorded data are generated from the replay in Historical Data.</span>
      </div>
      <ErrorLine error={error} />
      {list && !list.length && <Empty>No reports yet.</Empty>}
      <ul className="space-y-2">
        {list?.map((r) => (
          <li key={r.id}>
            <button className="panel flex w-full flex-wrap items-center gap-3 p-3 text-left hover:border-accent/50" onClick={() => mx.report(r.id).then(setOpen).catch((e) => setError(errorText(e)))}>
              <FileText size={16} className="text-accent" />
              <div className="min-w-0 flex-1"><div className="text-sm text-white">{r.title}</div><div className="text-xs text-slate-500">{r.id} · {dateTime(r.createdAt)} · {r.createdBy}</div></div>
              <DataModeBadge mode={r.source} /><ModeBadge mode={r.mode} model={null} /><PriorityChip level={r.priority} />
            </button>
          </li>
        ))}
      </ul>
      {open && <Modal title="Maintenance report" onClose={() => setOpen(null)} wide><ReportView report={open} /></Modal>}
    </div>
  );
}

/* ------------------------------------------------------------------- page */

export function Maintenance() {
  const role = useRole();
  const [params, setParams] = useSearchParams();
  const tabs = TABS.filter((t) => can(role, t.permission));
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = tabs.some((t) => t.id === requested) ? requested! : tabs[0]?.id ?? 'priorities';
  const alertId = params.get('alert');

  return (
    <RequirePermission permission="alerts:view">
      <div className="mx-auto max-w-7xl space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-white"><Wrench size={20} className="text-accent" /> Maintenance Center</h1>
          <p className="text-sm text-slate-400">Inspection priorities, alerts, maintenance tasks, inspection history and reports. Alerts on this site come from simulated data.</p>
        </div>
        <div className="flex gap-6 overflow-x-auto border-b border-ink-600" role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setParams({ tab: id })}
              className={`flex items-center gap-2 whitespace-nowrap py-2.5 font-display text-[15px] font-semibold uppercase tracking-[0.08em] transition ${tab === id ? 'text-white shadow-[inset_0_-3px_0_var(--color-accent)]' : 'text-slate-400 hover:text-white'}`}>
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
        {tab === 'priorities' && <Priorities />}
        {tab === 'alerts' && <Alerts initialId={alertId} />}
        {tab === 'tasks' && <Tasks />}
        {tab === 'inspections' && <Tasks history />}
        {tab === 'reports' && <Reports />}
      </div>
    </RequirePermission>
  );
}
