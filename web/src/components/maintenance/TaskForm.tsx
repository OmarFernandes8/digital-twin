import { useState } from 'react';
import type { MaintenanceTask, PriorityLevel, TaskType } from '@dt/shared';
import { useSite } from '../../store/site';
import { errorText, mx, PRIORITIES, PRIORITY_STYLE, TASK_TYPES } from '../../lib/maintenance';
import { ErrorLine, Modal, useStaff } from './Bits';

export interface TaskDraft {
  machineId?: string;
  title?: string;
  description?: string;
  type?: TaskType;
  priority?: PriorityLevel;
  reportId?: string | null;
  origin?: 'manual' | 'ai';
  alertId?: string;
}

/** Creates a maintenance task, blank or prefilled from an AI recommendation or an alert. */
export function TaskForm({ draft, onClose, onCreated }: { draft: TaskDraft; onClose: () => void; onCreated: (t: MaintenanceTask) => void }) {
  const machines = useSite((s) => s.machines);
  const staff = useStaff();
  const [machineId, setMachineId] = useState(draft.machineId ?? machines[0]?.id ?? '');
  const [title, setTitle] = useState(draft.title ?? '');
  const [description, setDescription] = useState(draft.description ?? '');
  const [type, setType] = useState<TaskType>(draft.type ?? 'inspection');
  const [priority, setPriority] = useState<PriorityLevel>(draft.priority ?? 'medium');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const t = draft.alertId
        ? await mx.taskFromAlert(draft.alertId, { type, priority, assigneeId: assigneeId || null, dueDate: dueDate || null })
        : await mx.createTask({ machineId, title, description, type, priority, assigneeId: assigneeId || null, dueDate: dueDate || null, reportId: draft.reportId ?? null, origin: draft.origin ?? 'manual' });
      onCreated(t);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={draft.alertId ? `Create a task for alert ${draft.alertId}` : 'New maintenance task'} onClose={onClose}>
      <form className="space-y-3 text-sm" onSubmit={submit}>
        {!draft.alertId && (
          <>
            <label className="block">
              <span className="text-xs text-slate-400">Machine</span>
              <select className="input mt-1" value={machineId} onChange={(e) => setMachineId(e.target.value)}>
                {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Title</span>
              <input className="input mt-1" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="block">
              <span className="text-xs text-slate-400">Description</span>
              <textarea className="input mt-1 min-h-20" maxLength={4000} value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-slate-400">Type</span>
            <select className="input mt-1 capitalize" value={type} onChange={(e) => setType(e.target.value as TaskType)}>
              {TASK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-400">Priority</span>
            <select className="input mt-1" value={priority} onChange={(e) => setPriority(e.target.value as PriorityLevel)}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_STYLE[p].label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-400">Assign to</span>
            <select className="input mt-1" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Unassigned</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-slate-400">Due date</span>
            <input type="date" className="input mt-1" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
        </div>
        {draft.origin === 'ai' && <p className="text-xs text-slate-500">Created from an AI recommendation. The task is a plan for people to carry out; nothing is sent to the machine.</p>}
        <ErrorLine error={error} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create task'}</button>
        </div>
      </form>
    </Modal>
  );
}
