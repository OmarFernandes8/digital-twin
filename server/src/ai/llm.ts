import Anthropic from '@anthropic-ai/sdk';
import { getSettings } from '../settings';
import { getMachine, MACHINES, type AgentStep, type AiAnswer, type EvidenceItem, type PriorityLevel, type TaskType } from '@dt/shared';
import { liveAnalysis } from '../analysis/live';
import { getState } from '../machines/stateStore';
import { computePriorities } from '../maintenance/priority';
import { detectIntent, resolveMachines } from './rules';
import { runTool, ToolInputError, TOOLS } from './tools';

type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type ToolResultParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;
type Message = Anthropic.Beta.Messages.BetaMessage;

/** The smallest part of the SDK client the agent uses, so tests can pass a fake. */
export interface MessagesClient {
  beta: { messages: { create(params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming): Promise<Message> } };
}

export class LlmUnavailableError extends Error {}

const MAX_TURNS = 10;
const SUBMIT = 'submit_answer';

const SYSTEM = `You are the maintenance assistant of an industrial digital twin used in a university thesis on agentic AI for predictive maintenance. Staff ask you about the machines on the site.

How to work:
- Identify the machine(s) the question is about (call list_machines if unsure), then retrieve their data with the tools: current status, trends, anomaly history, recorded datasets, maintenance history and the site-wide priorities.
- Use get_possible_causes to ground any cause you mention in the rule base.
- Finish by calling ${SUBMIT} exactly once with your answer. Do not write the answer as plain text.

Rules you must follow:
- Use only values returned by the tools. Never invent a measurement, timestamp, threshold or dataset.
- Live values come from a simulation, not physical sensors. When a tool reports an injected simulated fault, say the readings reflect that demonstration fault.
- An anomaly flag is not a confirmed fault. Present causes as possible causes to be confirmed by inspection, never as a diagnosis.
- Figures from a "previous analysis" were reported by an earlier study (Isolation Forest); say they were reported, and do not compare them directly with this site's rule-based rates.
- If the question assumes a symptom the data does not show, say so plainly.
- You cannot control machines. Recommend actions for people to carry out.
- Write for maintenance staff: short, concrete sentences with values and units.`;

const SUBMIT_TOOL = {
  name: SUBMIT,
  description: 'Submit the final answer to the user. Call once, after retrieving the data.',
  input_schema: {
    type: 'object' as const,
    properties: {
      headline: { type: 'string', description: 'One-sentence direct answer to the question.' },
      summary: { type: 'array', items: { type: 'string' }, description: 'Two to six short paragraphs explaining the evidence (values, times, thresholds) and its meaning.' },
      possible_causes: {
        type: 'array',
        items: {
          type: 'object',
          properties: { cause: { type: 'string' }, basis: { type: 'string', description: 'The evidence that points to it.' } },
          required: ['cause', 'basis'],
          additionalProperties: false,
        },
      },
      recommendations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            machine_id: { type: 'string' },
            action: { type: 'string' },
            priority: { type: 'string', enum: ['urgent', 'high', 'medium', 'low'] },
            type: { type: 'string', enum: ['inspection', 'repair', 'lubrication', 'replacement', 'adjustment', 'other'] },
          },
          required: ['machine_id', 'action', 'priority', 'type'],
          additionalProperties: false,
        },
      },
      limitations: { type: 'array', items: { type: 'string' }, description: 'What the data cannot show or what is uncertain.' },
    },
    required: ['headline', 'summary', 'possible_causes', 'recommendations', 'limitations'],
    additionalProperties: false,
  },
};

interface Submitted {
  headline: string;
  summary: string[];
  possible_causes: Array<{ cause: string; basis: string }>;
  recommendations: Array<{ machine_id: string; action: string; priority: PriorityLevel; type: TaskType }>;
  limitations: string[];
}

const PRIORITIES = new Set(['urgent', 'high', 'medium', 'low']);
const TYPES = new Set(['inspection', 'repair', 'lubrication', 'replacement', 'adjustment', 'other']);

function validSubmission(x: unknown): x is Submitted {
  const s = x as Submitted;
  return (
    !!s && typeof s.headline === 'string' && Array.isArray(s.summary) && s.summary.every((p) => typeof p === 'string') &&
    Array.isArray(s.possible_causes) && s.possible_causes.every((c) => typeof c?.cause === 'string' && typeof c?.basis === 'string') &&
    Array.isArray(s.recommendations) && s.recommendations.every((r) => typeof r?.action === 'string' && !!getMachine(r?.machine_id) && PRIORITIES.has(r?.priority) && TYPES.has(r?.type)) &&
    Array.isArray(s.limitations) && s.limitations.every((l) => typeof l === 'string')
  );
}

export function llmConfigured(): boolean {
  // The administrator's AI mode setting (default from AI_PROVIDER) can force rule-based answers.
  if (getSettings().aiMode === 'rules') return false;
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export const llmModel = () => process.env.AI_MODEL || 'claude-opus-5-5';

let defaultClient: MessagesClient | null = null;
function client(): MessagesClient {
  if (!defaultClient) defaultClient = new Anthropic() as unknown as MessagesClient;
  return defaultClient;
}

function context(contextMachineId?: string | null): string {
  const lines = [`Current time: ${new Date().toISOString()}.`, `Site machines: ${MACHINES.map((m) => `${m.id} ${m.name}`).join('; ')}.`];
  if (contextMachineId && getMachine(contextMachineId)) lines.push(`The user is viewing ${contextMachineId}.`);
  return lines.join('\n');
}

/**
 * Agent loop on the Messages API: the model calls the read-only data tools, the
 * server runs them and returns the results, until the model submits its answer.
 * The evidence shown to the user is built here from the tool results, not from
 * the model's text.
 */
export async function llmAnswer(question: string, contextMachineId?: string | null, api: MessagesClient = client()): Promise<AiAnswer> {
  const model = llmModel();
  const messages: MessageParam[] = [{ role: 'user', content: `${context(contextMachineId)}\n\nQuestion: ${question}` }];
  const evidence: EvidenceItem[] = [];
  const steps: AgentStep[] = [];
  const touched = new Set<string>();
  let submitted: Submitted | null = null;
  let lastText = '';

  for (let turn = 0; turn < MAX_TURNS && !submitted; turn++) {
    const response = await api.beta.messages.create({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: SYSTEM,
      tools: [...TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema })), SUBMIT_TOOL],
      messages,
    });
    if (response.stop_reason === 'refusal') throw new LlmUnavailableError('The language model declined this request.');
    messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.Messages.BetaMessageContentParam });
    for (const b of response.content) if (b.type === 'text' && b.text.trim()) lastText = b.text.trim();

    const calls = response.content.filter((b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === 'tool_use');
    if (!calls.length) {
      if (response.stop_reason === 'max_tokens') throw new LlmUnavailableError('The language model ran out of output space.');
      // Ended without submitting: ask once more for the structured answer.
      messages.push({ role: 'user', content: `Please call ${SUBMIT} with your answer.` });
      continue;
    }

    const results: ToolResultParam[] = [];
    for (const call of calls) {
      const input = (call.input ?? {}) as Record<string, unknown>;
      if (call.name === SUBMIT) {
        if (validSubmission(input)) {
          submitted = input;
          results.push({ type: 'tool_result', tool_use_id: call.id, content: 'Answer received.' });
        } else {
          results.push({ type: 'tool_result', tool_use_id: call.id, is_error: true, content: 'The answer does not match the schema (check machine IDs, priority and type values). Call submit_answer again.' });
        }
        continue;
      }
      try {
        const r = runTool(call.name, input);
        if (typeof input.machine_id === 'string' && getMachine(input.machine_id)) touched.add(getMachine(input.machine_id)!.id);
        for (const e of r.evidence) if (!evidence.some((x) => x.machineId === e.machineId && x.label === e.label && x.value === e.value)) evidence.push(e);
        steps.push({ step: STEP_LABELS[call.name] ?? call.name, tool: call.name, detail: describeCall(call.name, input) });
        results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(r.data) });
      } catch (e) {
        const msg = e instanceof ToolInputError ? e.message : 'The tool failed.';
        if (!(e instanceof ToolInputError)) console.error('[ai] tool error', call.name, e);
        results.push({ type: 'tool_result', tool_use_id: call.id, is_error: true, content: msg });
      }
    }
    if (submitted) break;
    messages.push({ role: 'user', content: results });
  }
  if (!submitted) throw new LlmUnavailableError(lastText ? 'The language model did not return a structured answer.' : 'The language model did not finish within the step limit.');

  const s = submitted;
  for (const r of s.recommendations) touched.add(getMachine(r.machine_id)!.id);
  const resolved = resolveMachines(question, contextMachineId);
  const machineIds = touched.size ? [...touched] : resolved.ids;
  const intent = detectIntent(question, machineIds.length);
  const ranking = computePriorities((id) => liveAnalysis.get(id));
  const priority = intent === 'priority' || intent === 'overview' ? ranking : ranking.filter((p) => machineIds.includes(p.machineId));

  const limitations = [...s.limitations];
  const required = [
    'Live values are produced by the site simulation, not measured by physical sensors.',
    'Causes are possible causes from the data and rule base. None is confirmed until inspected.',
  ];
  for (const id of machineIds) {
    const sc = getState(id)?.scenario;
    if (sc) required.unshift(`A simulated fault ("${sc.title}") is being injected on ${id} for demonstration.`);
  }
  for (const r of required) if (!limitations.includes(r)) limitations.push(r);

  return {
    id: crypto.randomUUID(),
    question,
    intent,
    mode: 'llm',
    model,
    machineIds,
    headline: s.headline,
    summary: s.summary,
    narrative: null,
    evidence,
    possibleCauses: s.possible_causes,
    recommendations: s.recommendations.map((r) => ({ machineId: getMachine(r.machine_id)!.id, action: r.action, priority: r.priority, type: r.type })),
    priority,
    limitations,
    steps: [{ step: 'Identify the machine', detail: machineIds.length ? machineIds.join(', ') : 'Whole site' }, ...steps, { step: 'Write the answer', tool: SUBMIT, detail: `${s.possible_causes.length} possible causes, ${s.recommendations.length} actions` }],
    notice: `Generated by a language model (${model}) from the site’s data via read-only tools. The evidence list is taken directly from the tool results.`,
    reportId: null,
    createdAt: new Date().toISOString(),
  };
}

const STEP_LABELS: Record<string, string> = {
  list_machines: 'Identify the machine',
  get_machine_status: 'Retrieve sensor data',
  get_sensor_trends: 'Examine trends',
  get_anomaly_history: 'Examine anomalies and alerts',
  get_historical_evidence: 'Check recorded data',
  get_maintenance_priorities: 'Rank the site',
  get_maintenance_history: 'Check maintenance history',
  get_possible_causes: 'Look up possible causes',
};

function describeCall(name: string, input: Record<string, unknown>): string {
  const parts = Object.entries(input).map(([k, v]) => `${k}=${String(v)}`);
  return parts.length ? parts.join(', ') : 'site-wide';
}
