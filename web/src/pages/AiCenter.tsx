import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Bot, Loader2, Lock, SendHorizonal, ShieldCheck, Trash2 } from 'lucide-react';
import { can, type AiAnswer, type MaintenanceReport } from '@dt/shared';
import { useRole } from '../store/auth';
import { useSite } from '../store/site';
import { errorText, mx, type AiStatus } from '../lib/maintenance';
import { AnswerCard, ModeBadge } from '../components/ai/AnswerCard';
import { ErrorLine, Modal } from '../components/maintenance/Bits';
import { TaskForm, type TaskDraft } from '../components/maintenance/TaskForm';
import { ReportView } from '../components/reports/ReportView';

interface Conversation {
  answers: AiAnswer[];
  add: (a: AiAnswer) => void;
  patch: (id: string, p: Partial<AiAnswer>) => void;
  clear: () => void;
}
/** Kept for the browser tab, so moving between pages does not lose the conversation. */
const useConversation = create<Conversation>()(
  persist(
    (set) => ({
      answers: [],
      add: (a) => set((s) => ({ answers: [...s.answers, a].slice(-20) })),
      patch: (id, p) => set((s) => ({ answers: s.answers.map((a) => (a.id === id ? { ...a, ...p } : a)) })),
      clear: () => set({ answers: [] }),
    }),
    { name: 'dt-ai-conversation', storage: createJSONStorage(() => sessionStorage) },
  ),
);

/** Shared by the AI Center and the machine page: generate a report from an answer and show it. */
export function useReportFlow() {
  const [report, setReport] = useState<MaintenanceReport | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generate = async (machineId: string, answerId?: string) => {
    setBusyId(answerId ?? machineId);
    setError(null);
    try {
      const r = await mx.createReport({ machineId, answerId });
      setReport(r);
      return r;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setBusyId(null);
    }
  };
  const modal = report ? (
    <Modal title="Maintenance report" onClose={() => setReport(null)} wide>
      <ReportView report={report} />
    </Modal>
  ) : null;
  return { generate, busyId, error, modal };
}

function StatusLine({ status }: { status: AiStatus | null }) {
  if (!status) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
      <ModeBadge mode={status.mode} model={status.model} />
      <span>{status.description}</span>
    </div>
  );
}

function PublicExamples() {
  const [examples, setExamples] = useState<AiAnswer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    mx.examples().then(setExamples).catch((e) => setError(errorText(e)));
  }, []);
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-4 p-5">
        <div className="grid h-11 w-11 place-items-center rounded-2xl border border-ink-500 bg-ink-800 text-accent"><Lock size={18} /></div>
        <div className="min-w-0 flex-1 text-sm text-slate-300">
          <div className="font-medium text-white">Asking the assistant is for maintenance staff</div>
          Below are example answers on the demonstration site’s current data, produced by the rule-based analysis. They contain no staff notes or reports.
        </div>
        <Link to="/login" className="btn-primary">Sign in as staff</Link>
      </div>
      <ErrorLine error={error} />
      {!examples && !error && <div className="text-sm text-slate-500">Loading examples…</div>}
      {examples?.map((a) => (
        <div key={a.id} className="space-y-2">
          <div className="text-sm text-slate-400">Example question: <span className="text-white">“{a.question}”</span></div>
          <AnswerCard answer={a} />
        </div>
      ))}
    </div>
  );
}

export function AiCenter() {
  const role = useRole();
  const machines = useSite((s) => s.machines);
  const { answers, add, patch, clear } = useConversation();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [question, setQuestion] = useState('');
  const [context, setContext] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const reports = useReportFlow();
  const allowed = can(role, 'ai:use');

  useEffect(() => {
    mx.aiStatus().then(setStatus).catch(() => undefined);
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [answers.length, pending]);

  const send = async (q: string) => {
    const text = q.trim();
    if (text.length < 3 || pending) return;
    setPending(text);
    setError(null);
    setQuestion('');
    try {
      add(await mx.ask(text, context || null));
    } catch (e) {
      setError(errorText(e));
      setQuestion(text);
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-white"><Bot className="text-accent" size={22} /> Agentic AI Center</h1>
          <p className="text-sm text-slate-400">Ask about machine condition, possible causes and maintenance priorities. Answers cite the site’s data.</p>
        </div>
        <StatusLine status={status} />
      </div>

      {!allowed ? (
        <PublicExamples />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          <div className="min-w-0 space-y-4">
            {answers.length === 0 && !pending && (
              <div className="panel p-6 text-center text-sm text-slate-400">
                <Bot className="mx-auto mb-2 text-accent" size={28} />
                Ask a question below or pick a suggestion. The assistant identifies the machine, retrieves its data, examines anomalies and trends, and explains the evidence.
              </div>
            )}
            {answers.map((a) => (
              <div key={a.id} className="space-y-2">
                <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm border border-accent/30 bg-accent/10 px-4 py-2 text-sm text-white">{a.question}</div>
                <AnswerCard
                  answer={a}
                  onCreateTask={setTaskDraft}
                  reportBusy={reports.busyId === a.id}
                  onReport={async (machineId, answerId) => {
                    const r = await reports.generate(machineId, answerId);
                    if (r) patch(a.id, { reportId: r.id });
                  }}
                />
              </div>
            ))}
            {pending && (
              <div className="space-y-2">
                <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm border border-accent/30 bg-accent/10 px-4 py-2 text-sm text-white">{pending}</div>
                <div className="panel flex items-center gap-3 p-4 text-sm text-slate-400" role="status">
                  <Loader2 className="animate-spin text-accent" size={16} /> Retrieving the machine data and analysing it…
                </div>
              </div>
            )}
            <ErrorLine error={error ?? reports.error} />
            {notice && <p className="rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-xs text-green-200" role="status">{notice}</p>}
            <div ref={endRef} />

            <form className="panel sticky bottom-0 space-y-2 p-3" onSubmit={(e) => { e.preventDefault(); void send(question); }}>
              <div className="flex gap-2">
                <label className="sr-only" htmlFor="ai-q">Question</label>
                <input id="ai-q" className="input" placeholder="e.g. Why is Machine 2 showing unusual vibration?" maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} disabled={!!pending} />
                <button className="btn-primary shrink-0" disabled={!!pending || question.trim().length < 3} aria-label="Ask"><SendHorizonal size={16} /></button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <label htmlFor="ai-ctx">Machine in focus</label>
                <select id="ai-ctx" className="input w-auto py-1 text-xs" value={context} onChange={(e) => setContext(e.target.value)}>
                  <option value="">None (named in the question)</option>
                  {machines.map((m) => <option key={m.id} value={m.id}>{m.id} · {m.name}</option>)}
                </select>
                {answers.length > 0 && (
                  <button type="button" className="ml-auto inline-flex items-center gap-1 hover:text-slate-300" onClick={clear}><Trash2 size={12} /> Clear conversation</button>
                )}
              </div>
            </form>
          </div>

          <aside className="space-y-4">
            <div className="panel p-4">
              <div className="panel-title">Suggested questions</div>
              <div className="mt-3 flex flex-col gap-2">
                {(status?.suggestions ?? []).map((s) => (
                  <button key={s} className="rounded-xl border border-ink-600 bg-ink-900/60 px-3 py-2 text-left text-xs text-slate-300 transition hover:border-accent/50 hover:text-white disabled:opacity-50" disabled={!!pending} onClick={() => void send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="panel space-y-2 p-4 text-xs text-slate-400">
              <div className="flex items-center gap-2 panel-title"><ShieldCheck size={13} className="text-accent" /> Ground rules</div>
              <p>Uses only the site’s data: live simulated readings, recorded datasets and earlier reported analysis, each labelled.</p>
              <p>Anomalies are flags, not confirmed faults. Causes are possibilities to check by inspection.</p>
              <p>The assistant reads data only. It cannot start, stop or change any machine.</p>
              <p>Language-model keys stay on the server; without one, answers are rule-based and labelled.</p>
            </div>
          </aside>
        </div>
      )}

      {taskDraft && (
        <TaskForm draft={taskDraft} onClose={() => setTaskDraft(null)} onCreated={(t) => { setTaskDraft(null); setNotice(`Task ${t.id} created for ${t.machineId}. It is listed in the Maintenance Center.`); }} />
      )}
      {reports.modal}
    </div>
  );
}
