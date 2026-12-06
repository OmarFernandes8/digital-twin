import { Router } from 'express';
import { z } from 'zod';
import { getMachine, PRIORITY_META, type AiAnswer, type MachineConfig } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { aiStatus, allowAsk, ask, publicExamples, SUGGESTED_QUESTIONS } from '../ai';
import { analyzeMachine } from '../ai/rules';
import { historicalSummary } from '../ai/tools';
import { liveAnalysis } from '../analysis/live';
import { simulator } from '../simulation/engine';
import { getState } from '../machines/stateStore';
import { computePriorities } from '../maintenance/priority';
import { historicalReport, liveReport, ReportError } from '../reports/generate';
import { getReport, listReports } from '../reports/repository';
import { audit } from '../audit';
import { renderReportPdf } from '../reports/pdf';

export const aiRouter = Router();

/** Recent answers, so a report can be written from an answer the user has seen. */
const answers = new Map<string, { userId: string; answer: AiAnswer }>();
function remember(userId: string, a: AiAnswer) {
  answers.set(a.id, { userId, answer: a });
  if (answers.size > 200) answers.delete(answers.keys().next().value!);
}

aiRouter.get('/ai/status', requirePermission('site:view'), (_req, res) => {
  res.json({ ...aiStatus(), suggestions: SUGGESTED_QUESTIONS });
});

aiRouter.get('/ai/examples', requirePermission('site:view'), (_req, res) => {
  res.json(publicExamples());
});

const Ask = z.object({ question: z.string().trim().min(3).max(500), machineId: z.string().max(20).nullable().optional() });
aiRouter.post('/ai/ask', requirePermission('ai:use'), async (req, res) => {
  const p = Ask.safeParse(req.body);
  if (!p.success) {
    res.status(400).json({ error: 'Ask a question of 3 to 500 characters.' });
    return;
  }
  if (!allowAsk(req.user!.id)) {
    res.status(429).json({ error: 'Too many questions in a short time. Please wait a few minutes.' });
    return;
  }
  const answer = await ask(p.data.question, p.data.machineId ?? null);
  remember(req.user!.id, answer);
  res.json(answer);
});

/* --------------------------------------------------------------- reports */

const NewReport = z.object({
  machineId: z.string(),
  source: z.enum(['live', 'historical']).default('live'),
  datasetId: z.string().optional(),
  cursor: z.number().int().min(0).optional(),
  answerId: z.string().optional(),
});
aiRouter.post('/reports', requirePermission('ai:use'), async (req, res) => {
  const p = NewReport.safeParse(req.body);
  if (!p.success) {
    res.status(400).json({ error: 'The report request is not valid.' });
    return;
  }
  try {
    const { machineId, source, datasetId, cursor, answerId } = p.data;
    if (source === 'historical') {
      if (!datasetId) throw new ReportError('Choose a dataset for a report on recorded data');
      const hr = historicalReport(machineId, datasetId, cursor, req.user!);
      audit(req.user, 'report.create', { type: 'report', id: hr.id }, `Generated a report on recorded data for ${machineId}`, { machineId });
      res.status(201).json(hr);
      return;
    }
    if (!allowAsk(req.user!.id)) {
      res.status(429).json({ error: 'Too many requests in a short time. Please wait a few minutes.' });
      return;
    }
    const kept = answerId ? answers.get(answerId) : undefined;
    const answer = kept && kept.userId === req.user!.id ? kept.answer : undefined;
    const report = await liveReport(machineId, req.user!, answer);
    if (answer) answer.reportId = report.id;
    audit(req.user, 'report.create', { type: 'report', id: report.id }, `Generated a maintenance report for ${machineId}`, { machineId });
    res.status(201).json(report);
  } catch (e) {
    if (e instanceof ReportError) res.status(400).json({ error: e.message });
    else throw e;
  }
});

aiRouter.get('/reports', requirePermission('ai:use'), (req, res) => {
  res.json(listReports({ machineId: typeof req.query.machineId === 'string' ? req.query.machineId : undefined }));
});

aiRouter.get('/reports/:id', requirePermission('ai:use'), (req, res) => {
  const r = getReport(String(req.params.id));
  if (!r) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  res.json(r);
});

aiRouter.get('/reports/:id/pdf', requirePermission('ai:use'), async (req, res) => {
  const r = getReport(String(req.params.id));
  if (!r) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  const pdf = await renderReportPdf(r);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${r.id}-${r.machineId}.pdf"`);
  res.send(pdf);
});

/* ------------------------------------------------------------ comparison */

function side(m: MachineConfig) {
  const h = liveAnalysis.get(m.id);
  const r = simulator.latest(m.id);
  const x = analyzeMachine(m);
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    state: getState(m.id)?.state ?? null,
    scenario: getState(m.id)?.scenario ?? null,
    health: h ? { score: h.score, status: h.status, anomalyRate: h.anomalyRate, components: h.components } : null,
    latestAt: r?.ts ?? null,
    priority: x.priority ?? null,
    headline: x.headline,
    recommendations: x.recommendations,
    historical: historicalSummary(m).map((d) => ({
      datasetId: d.dataset.id,
      name: d.dataset.name,
      readings: d.readings,
      overallRate: d.overallRate,
      recentRate: d.recentRate,
      finalHealth: d.finalHealth,
      changes: d.changes,
    })),
    priorAnalysis: m.priorAnalysis ?? null,
  };
}

/**
 * Side-by-side comparison of two machines. Measurements are compared only when
 * both machines have the same sensor with the same unit; others are explained.
 */
aiRouter.get('/compare', requirePermission('machine:view-detail'), (req, res) => {
  const a = getMachine(String(req.query.a ?? ''));
  const b = getMachine(String(req.query.b ?? ''));
  if (!a || !b || a.id === b.id) {
    res.status(400).json({ error: 'Choose two different machines' });
    return;
  }
  const ra = simulator.latest(a.id);
  const rb = simulator.latest(b.id);
  const keys = [...new Set([...a.sensors.map((s) => s.key), ...b.sensors.map((s) => s.key)])];
  const metrics = keys.map((key) => {
    const sa = a.sensors.find((s) => s.key === key);
    const sb = b.sensors.find((s) => s.key === key);
    const ref = (sa ?? sb)!;
    let comparable = !!sa && !!sb && sa.unit === sb.unit;
    let note: string | null = null;
    if (!sa || !sb) {
      const has = sa ? a : b;
      const other = sa ? b : a;
      const similar = other.sensors.find((s) => s.kind === ref.kind);
      note = similar
        ? `Only ${has.id} has this sensor. ${other.id} measures ${ref.kind} as "${similar.label}"${similar.unit !== ref.unit ? ` in ${similar.unit || 'an unstated unit'}` : ''}, a different measurement, so the values are not compared.`
        : `Only ${has.id} measures this.`;
    } else if (sa.unit !== sb.unit) {
      note = `Different units (${sa.unit || 'none'} vs ${sb.unit || 'none'}).`;
    } else if (sa.unitNote || sb.unitNote) {
      note = sa.unitNote ?? sb.unitNote ?? null;
    }
    if (a.type !== b.type && comparable && ref.kind !== 'environment') {
      note = `Same quantity on different machine types: normal ranges differ (${sa!.normalMin}–${sa!.normalMax} vs ${sb!.normalMin}–${sb!.normalMax}${ref.unit ? ` ${ref.unit}` : ''}).`;
      comparable = false;
    }
    const v = (r: typeof ra, s: typeof sa) => (s && r && typeof r.values[s.key] === 'number' ? (r.values[s.key] as number) : null);
    return { key, label: ref.label, unit: ref.unit, kind: ref.kind, comparable, note, a: v(ra, sa), b: v(rb, sb) };
  });
  const A = side(a);
  const B = side(b);
  const pa = A.priority?.score ?? 0;
  const pb = B.priority?.score ?? 0;
  const first = pa === pb ? null : pa > pb ? A : B;
  res.json({
    a: A,
    b: B,
    metrics,
    attention: first
      ? {
          machineId: first.id,
          text: `${first.id} needs earlier diagnostic attention: ${PRIORITY_META[first.priority!.level].label.toLowerCase()} priority, score ${first.priority!.score} vs ${(first === A ? B : A).priority?.score ?? 0}.`,
          reasons: first.priority!.reasons,
        }
      : { machineId: null, text: 'Both machines have the same priority score on the available evidence.', reasons: [] },
    notes: [
      'Live values come from the site simulation. Recorded data and previously reported figures are shown separately and labelled.',
      'The comparison uses rule-based analysis. Recommendations are possible actions, to be confirmed by inspection.',
    ],
  });
});
