import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getMachine, type Alert, type AlertStatus, type TaskStatus } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { findUser, listUsers } from '../auth/users';
import { alertEngine } from '../alerts/engine';
import { alertCounts, getAlert, listAlerts, updateAlert } from '../alerts/repository';
import { addNote, listNotes } from '../maintenance/notes';
import { createTask, getTask, listTasks, updateTask } from '../maintenance/tasks';
import { computePriorities, PRIORITY_RULES } from '../maintenance/priority';
import { liveAnalysis } from '../analysis/live';
import { audit } from '../audit';

export const maintenanceRouter = Router();

const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
const Text = z.string().trim().min(1).max(2000);
const Priority = z.enum(['low', 'medium', 'high', 'urgent']);
const TaskType = z.enum(['inspection', 'repair', 'lubrication', 'replacement', 'adjustment', 'other']);
const DueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable().optional();
const StaffId = z.string().refine((id) => {
  const u = findUser(id);
  return !!u && u.role !== 'visitor';
}, 'Unknown staff member');

function bad(res: Response, err: z.ZodError) {
  res.status(400).json({ error: 'The request is not valid.', details: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`) });
}

function alertOr404(req: Request, res: Response): Alert | null {
  const a = getAlert(String(req.params.id));
  if (!a) res.status(404).json({ error: 'Alert not found' });
  return a;
}

/* ---------------------------------------------------------------- alerts */

/** Counts only: shown on the public notification bell. */
maintenanceRouter.get('/alerts/summary', requirePermission('site:view'), (_req, res) => {
  res.json(alertCounts());
});

maintenanceRouter.get('/alerts', requirePermission('alerts:view'), (req, res) => {
  const status = str(req.query.status) as AlertStatus | 'unresolved' | undefined;
  if (status && !['open', 'acknowledged', 'resolved', 'unresolved'].includes(status)) {
    res.status(400).json({ error: 'Unknown status' });
    return;
  }
  res.json(listAlerts({ status, machineId: str(req.query.machineId), limit: Number(req.query.limit) || 200 }));
});

maintenanceRouter.get('/alerts/:id', requirePermission('alerts:view'), (req, res) => {
  const a = alertOr404(req, res);
  if (a) res.json({ alert: a, notes: listNotes('alert', a.id), task: a.taskId ? getTask(a.taskId) : null });
});

const ProblemReport = z.object({ machineId: z.string(), description: Text, severity: z.enum(['warning', 'critical']).default('warning') });
maintenanceRouter.post('/alerts/report', requirePermission('problems:report'), (req, res) => {
  const p = ProblemReport.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  if (!getMachine(p.data.machineId)) {
    res.status(400).json({ error: 'Unknown machine' });
    return;
  }
  const created = alertEngine.createOperatorReport(p.data.machineId, p.data.description, p.data.severity, req.user!);
  audit(req.user, 'alert.report', { type: 'alert', id: created.id }, `Reported a ${p.data.severity} problem on ${p.data.machineId}`, { machineId: p.data.machineId });
  res.status(201).json(created);
});

const NoteBody = z.object({ text: Text });
const OptionalNote = z.object({ note: z.string().trim().max(2000).optional() });

maintenanceRouter.post('/alerts/:id/acknowledge', requirePermission('alerts:acknowledge'), (req, res) => {
  const p = OptionalNote.safeParse(req.body ?? {});
  if (!p.success) return bad(res, p.error);
  const a = alertOr404(req, res);
  if (!a) return;
  if (a.status !== 'open') {
    res.status(409).json({ error: `The alert is already ${a.status}` });
    return;
  }
  const updated = updateAlert(a.id, { status: 'acknowledged', acknowledgedBy: req.user!.name, acknowledgedAt: new Date().toISOString() });
  if (p.data.note) addNote('alert', a.id, req.user!, p.data.note);
  audit(req.user, 'alert.acknowledge', { type: 'alert', id: a.id }, `Acknowledged alert ${a.id} on ${a.machineId}: ${a.title}`, { machineId: a.machineId });
  alertEngine.notify();
  res.json(updated);
});

maintenanceRouter.post('/alerts/:id/notes', requirePermission('alerts:acknowledge'), (req, res) => {
  const p = NoteBody.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const a = alertOr404(req, res);
  if (a) res.status(201).json(addNote('alert', a.id, req.user!, p.data.text));
});

const Resolve = z.object({ resolution: Text });
maintenanceRouter.post('/alerts/:id/resolve', requirePermission('alerts:acknowledge'), (req, res) => {
  const p = Resolve.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const a = alertOr404(req, res);
  if (!a) return;
  if (a.status === 'resolved') {
    res.status(409).json({ error: 'The alert is already resolved' });
    return;
  }
  const now = new Date().toISOString();
  const updated = updateAlert(a.id, {
    status: 'resolved',
    resolvedBy: req.user!.name,
    resolvedAt: now,
    resolution: p.data.resolution,
    ...(a.acknowledgedAt ? {} : { acknowledgedBy: req.user!.name, acknowledgedAt: now }),
  });
  alertEngine.forget(a.id);
  audit(req.user, 'alert.resolve', { type: 'alert', id: a.id }, `Resolved alert ${a.id} on ${a.machineId}`, { machineId: a.machineId, resolution: p.data.resolution });
  alertEngine.notify();
  res.json(updated);
});

const Assign = z.object({ userId: StaffId.nullable() });
maintenanceRouter.post('/alerts/:id/assign', requirePermission('maintenance:manage'), (req, res) => {
  const p = Assign.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const a = alertOr404(req, res);
  if (!a) return;
  res.json(updateAlert(a.id, { assignedTo: p.data.userId }));
  audit(req.user, 'alert.assign', { type: 'alert', id: a.id }, `${p.data.userId ? `Assigned alert ${a.id} to ${findUser(p.data.userId)?.name ?? p.data.userId}` : `Unassigned alert ${a.id}`}`, { machineId: a.machineId });
  alertEngine.notify();
});

const TaskFromAlert = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  type: TaskType.default('inspection'),
  priority: Priority.optional(),
  assigneeId: StaffId.nullable().optional(),
  dueDate: DueDate,
});
maintenanceRouter.post('/alerts/:id/task', requirePermission('maintenance:manage'), (req, res) => {
  const p = TaskFromAlert.safeParse(req.body ?? {});
  if (!p.success) return bad(res, p.error);
  const a = alertOr404(req, res);
  if (!a) return;
  if (a.taskId && getTask(a.taskId)) {
    res.status(409).json({ error: `Task ${a.taskId} already exists for this alert` });
    return;
  }
  const task = createTask(
    {
      machineId: a.machineId,
      title: p.data.title ?? `Inspect ${a.machineId}: ${a.title}`,
      description: p.data.description ?? `${a.message}\nEvidence: ${a.evidence}\nSuggested action: ${a.suggestedAction}`,
      type: p.data.type,
      priority: p.data.priority ?? (a.severity === 'critical' ? 'urgent' : 'high'),
      origin: 'alert',
      alertId: a.id,
      assigneeId: p.data.assigneeId ?? a.assignedTo ?? null,
      dueDate: p.data.dueDate ?? null,
    },
    req.user!.name,
  );
  updateAlert(a.id, {
    taskId: task.id,
    ...(task.assigneeId ? { assignedTo: task.assigneeId } : {}),
    ...(a.status === 'open' ? { status: 'acknowledged' as const, acknowledgedBy: req.user!.name, acknowledgedAt: new Date().toISOString() } : {}),
  });
  audit(req.user, 'task.create', { type: 'task', id: task.id }, `Created task ${task.id} from alert ${a.id} on ${a.machineId}`, { machineId: a.machineId, alertId: a.id });
  alertEngine.notify();
  res.status(201).json(task);
});

/* ----------------------------------------------------------------- tasks */

maintenanceRouter.get('/tasks', requirePermission('maintenance:manage'), (req, res) => {
  const status = str(req.query.status) as TaskStatus | 'active' | undefined;
  if (status && !['open', 'in_progress', 'completed', 'cancelled', 'active'].includes(status)) {
    res.status(400).json({ error: 'Unknown status' });
    return;
  }
  res.json(listTasks({ status, machineId: str(req.query.machineId), assigneeId: str(req.query.assigneeId), limit: Number(req.query.limit) || 300 }));
});

const NewTaskBody = z.object({
  machineId: z.string().refine((id) => !!getMachine(id), 'Unknown machine'),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(4000).default(''),
  type: TaskType,
  priority: Priority,
  assigneeId: StaffId.nullable().optional(),
  dueDate: DueDate,
  reportId: z.string().max(40).nullable().optional(),
  origin: z.enum(['manual', 'ai']).default('manual'),
});
maintenanceRouter.post('/tasks', requirePermission('maintenance:manage'), (req, res) => {
  const p = NewTaskBody.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const task = createTask({ ...p.data, assigneeId: p.data.assigneeId ?? null, dueDate: p.data.dueDate ?? null, reportId: p.data.reportId ?? null }, req.user!.name);
  audit(req.user, 'task.create', { type: 'task', id: task.id }, `Created task ${task.id} for ${task.machineId}: ${task.title}`, { machineId: task.machineId, origin: task.origin });
  res.status(201).json(task);
});

maintenanceRouter.get('/tasks/:id', requirePermission('maintenance:manage'), (req, res) => {
  const t = getTask(String(req.params.id));
  if (!t) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  res.json({ task: t, notes: listNotes('task', t.id), alert: t.alertId ? getAlert(t.alertId) : null });
});

const TaskPatch = z.object({
  status: z.enum(['open', 'in_progress', 'completed', 'cancelled']).optional(),
  priority: Priority.optional(),
  assigneeId: StaffId.nullable().optional(),
  dueDate: DueDate,
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(4000).optional(),
  findings: z.string().trim().max(4000).nullable().optional(),
});
maintenanceRouter.patch('/tasks/:id', requirePermission('maintenance:manage'), (req, res) => {
  const p = TaskPatch.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const t = getTask(String(req.params.id));
  if (!t) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  const patch = { ...p.data } as Parameters<typeof updateTask>[1];
  const now = new Date().toISOString();
  if (p.data.status && p.data.status !== t.status) {
    if (t.status === 'completed' || t.status === 'cancelled') {
      res.status(409).json({ error: `The task is already ${t.status}` });
      return;
    }
    if (p.data.status === 'in_progress' && !t.startedAt) patch.startedAt = now;
    if (p.data.status === 'completed') {
      if (!(p.data.findings ?? t.findings)) {
        res.status(400).json({ error: 'Record the inspection findings before completing the task.' });
        return;
      }
      patch.completedAt = now;
      patch.completedBy = req.user!.name;
    }
  }
  const updated = updateTask(t.id, patch)!;
  if (updated.status !== t.status) {
    audit(req.user, `task.${updated.status === 'in_progress' ? 'start' : updated.status === 'completed' ? 'complete' : updated.status === 'cancelled' ? 'cancel' : 'reopen'}`,
      { type: 'task', id: t.id }, `Task ${t.id} on ${t.machineId}: ${t.status} → ${updated.status}`, { machineId: t.machineId });
  } else if (p.data.assigneeId !== undefined && p.data.assigneeId !== t.assigneeId) {
    audit(req.user, 'task.assign', { type: 'task', id: t.id }, `Task ${t.id} assigned to ${p.data.assigneeId ? findUser(p.data.assigneeId)?.name ?? p.data.assigneeId : 'nobody'}`, { machineId: t.machineId });
  }
  // Completing the task resolves its alert, with the findings as the resolution.
  if (updated.status === 'completed' && updated.alertId) {
    const a = getAlert(updated.alertId);
    if (a && a.status !== 'resolved') {
      updateAlert(a.id, { status: 'resolved', resolvedBy: req.user!.name, resolvedAt: now, resolution: `Task ${updated.id} completed: ${updated.findings}`, ...(a.acknowledgedAt ? {} : { acknowledgedBy: req.user!.name, acknowledgedAt: now }) });
      alertEngine.forget(a.id);
      alertEngine.notify();
    }
  }
  res.json(updated);
});

maintenanceRouter.post('/tasks/:id/notes', requirePermission('maintenance:manage'), (req, res) => {
  const p = NoteBody.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const t = getTask(String(req.params.id));
  if (!t) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  res.status(201).json(addNote('task', t.id, req.user!, p.data.text));
});

/* ------------------------------------------------------- staff, priorities */

maintenanceRouter.get('/staff', requirePermission('maintenance:manage'), (_req, res) => {
  res.json(listUsers().filter((u) => u.role !== 'visitor').map(({ id, name, role }) => ({ id, name, role })));
});

maintenanceRouter.get('/priorities', requirePermission('alerts:view'), (_req, res) => {
  res.json({ rules: PRIORITY_RULES, ranking: computePriorities((id) => liveAnalysis.get(id)) });
});
