import type { AiAnswer } from '@dt/shared';
import { llmAnswer, llmConfigured, llmModel, LlmUnavailableError, type MessagesClient } from './llm';
import { ruleBasedAnswer } from './rules';

export interface AiStatus {
  mode: 'llm' | 'rule_based';
  model: string | null;
  description: string;
}

export function aiStatus(): AiStatus {
  return llmConfigured()
    ? { mode: 'llm', model: llmModel(), description: 'A language model answers through read-only tools over the site’s data. If it is unavailable, the rule-based analysis answers instead and says so.' }
    : { mode: 'rule_based', model: null, description: 'No language model is connected. Answers come from documented rules applied to the site’s data and are labelled as rule-based.' };
}

/** Answers a staff question, with the language model when one is configured and the rule base otherwise. */
export async function ask(question: string, contextMachineId?: string | null, client?: MessagesClient): Promise<AiAnswer> {
  if (!llmConfigured() && !client) return ruleBasedAnswer(question, contextMachineId);
  try {
    return await llmAnswer(question, contextMachineId, client);
  } catch (e) {
    const reason = e instanceof LlmUnavailableError ? e.message : 'The language model could not be reached.';
    if (!(e instanceof LlmUnavailableError)) console.error('[ai] language model error', e instanceof Error ? e.message : e);
    const fallback = ruleBasedAnswer(question, contextMachineId);
    fallback.notice = `${reason} This answer was produced by the rule-based analysis instead. ${fallback.notice}`;
    return fallback;
  }
}

export const SUGGESTED_QUESTIONS = [
  'Which machine should be inspected first?',
  'Why is Machine 2 showing unusual vibration?',
  'Compare the health of the two wind turbines',
  'What maintenance actions do you recommend for the centrifugal pump?',
  'Is the gearbox overheating?',
  'Generate a maintenance report for the bearing test rig',
];

const PUBLIC_QUESTIONS = SUGGESTED_QUESTIONS.slice(0, 3);
let examplesCache: { at: number; answers: AiAnswer[] } | null = null;

/**
 * Examples for public visitors: rule-based answers on simulated and published
 * data. Staff-written content (operator reports, notes) is removed.
 */
export function publicExamples(): AiAnswer[] {
  if (examplesCache && Date.now() - examplesCache.at < 30_000) return examplesCache.answers;
  const answers = PUBLIC_QUESTIONS.map((q) => {
    const a = ruleBasedAnswer(q);
    a.steps = a.steps.filter((s) => s.step !== 'Operator report');
    a.evidence = a.evidence.filter((e) => !/operator/i.test(e.label));
    return a;
  });
  examplesCache = { at: Date.now(), answers };
  return answers;
}

/** Simple sliding-window limit per user, mainly to bound model usage. */
const recent = new Map<string, number[]>();
export const ASK_LIMIT = { count: 20, windowMs: 5 * 60_000 };

export function allowAsk(userId: string, now = Date.now()): boolean {
  const list = (recent.get(userId) ?? []).filter((t) => now - t < ASK_LIMIT.windowMs);
  if (list.length >= ASK_LIMIT.count) {
    recent.set(userId, list);
    return false;
  }
  list.push(now);
  recent.set(userId, list);
  return true;
}
