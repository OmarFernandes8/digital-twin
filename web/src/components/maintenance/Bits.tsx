import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FlaskConical, X } from 'lucide-react';
import type { AlertStatus, PriorityLevel, TaskStatus, MachineRuntimeState } from '@dt/shared';
import { ALERT_STATUS_STYLE, PRIORITY_STYLE, SEVERITY_STYLE, SOURCE_STYLE, TASK_STATUS_STYLE, mx, type StaffMember } from '../../lib/maintenance';

export const PriorityChip = ({ level, score }: { level: PriorityLevel; score?: number }) => (
  <span className={`chip ${PRIORITY_STYLE[level].className}`}>
    {PRIORITY_STYLE[level].label}{score !== undefined && <span className="font-mono opacity-80">{score}</span>}
  </span>
);
export const SeverityChip = ({ severity }: { severity: 'warning' | 'critical' }) => (
  <span className={`chip ${SEVERITY_STYLE[severity].className}`}>{SEVERITY_STYLE[severity].label}</span>
);
export const AlertStatusChip = ({ status }: { status: AlertStatus }) => (
  <span className={`chip ${ALERT_STATUS_STYLE[status].className}`}>{ALERT_STATUS_STYLE[status].label}</span>
);
export const TaskStatusChip = ({ status }: { status: TaskStatus }) => (
  <span className={`chip ${TASK_STATUS_STYLE[status].className}`}>{TASK_STATUS_STYLE[status].label}</span>
);
export const SourceChip = ({ source }: { source: string }) => {
  const s = SOURCE_STYLE[source] ?? SOURCE_STYLE.SYSTEM;
  return <span className={`chip shrink-0 bg-ink-900/60 ${s.className}`} title={s.title}>{s.label}</span>;
};

/** Shown wherever a machine has an injected demonstration fault. */
export function ScenarioChip({ scenario }: { scenario: MachineRuntimeState['scenario'] }) {
  if (!scenario) return null;
  const phase = { developing: 'developing', present: 'present', recovering: 'recovering' }[scenario.phase];
  return (
    <span className="chip whitespace-nowrap border-violet-400/50 bg-violet-400/10 text-violet-200" title={`${scenario.title}: injected into the simulation for demonstration. Not a real machine fault.`}>
      <FlaskConical size={11} /> Simulated fault · {phase}
    </span>
  );
}

export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // Portal: an ancestor with backdrop-filter would otherwise become the containing block of this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-950/70 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`panel max-h-[90vh] w-full overflow-y-auto p-5 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <button className="rounded-lg p-1 text-slate-400 hover:bg-ink-700 hover:text-white" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

let staffCache: Promise<StaffMember[]> | null = null;
export function useStaff(enabled = true): StaffMember[] {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  useEffect(() => {
    if (!enabled) return;
    staffCache ??= mx.staff().catch((e) => { staffCache = null; throw e; });
    staffCache.then(setStaff).catch(() => setStaff([]));
  }, [enabled]);
  return staff;
}

export function staffName(staff: StaffMember[], id: string | null | undefined) {
  if (!id) return 'Unassigned';
  return staff.find((s) => s.id === id)?.name ?? id;
}

export function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg border border-crit/40 bg-crit/10 px-3 py-2 text-xs text-red-200">{error}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-ink-600 p-6 text-center text-sm text-slate-500">{children}</div>;
}
