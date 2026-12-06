import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import type Anthropic from '@anthropic-ai/sdk';
import { getMachine, type LiveHealth, type MachineReading } from '@dt/shared';
import { openDb } from '../src/db';
import { seedDatasets } from '../src/datasets/seed';
import { ensureAnalyzed } from '../src/datasets/analysis';
import { seedUsers } from '../src/auth/users';
import { createApp } from '../src/app';
import { FAULT_SCENARIOS, ScenarioSchedule } from '../src/simulation/scenarios';
import { Simulator, simulator } from '../src/simulation/engine';
import { liveAnalysis } from '../src/analysis/live';
import { AlertEngine, CLEAR_AFTER, RAISE_AFTER } from '../src/alerts/engine';
import { getAlert, listAlerts } from '../src/alerts/repository';
import { computePriorities, priorityLevel } from '../src/maintenance/priority';
import { detectIntent, resolveMachines, ruleBasedAnswer } from '../src/ai/rules';
import { ask, allowAsk, ASK_LIMIT, publicExamples } from '../src/ai';
import { llmAnswer, LlmUnavailableError, type MessagesClient } from '../src/ai/llm';
import { runTool } from '../src/ai/tools';
import { historicalReport } from '../src/reports/generate';
import { pdfText, renderReportPdf } from '../src/reports/pdf';

const PASSWORD = 'test-pass';
const app = createApp();
const engineerUser = { id: 'u-eng', name: 'Test Engineer', email: 'eng@test', role: 'engineer' as const };

before(() => {
  openDb(':memory:');
  seedDatasets();
  ensureAnalyzed();
  seedUsers(PASSWORD);
  // Backdated warm-up of the site simulator, before any fault scenario starts.
  simulator.onTick((r) => liveAnalysis.process(r));
  simulator.warmUp(120);
});

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200);
  return res.body.token;
}

/* -------------------------------------------------------------- scenarios */

test('fault scenario schedule ramps, holds, recovers and cycles', () => {
  const t0 = 1_000_000;
  const sch = new ScenarioSchedule(FAULT_SCENARIOS, t0, { rampSec: 100, holdSec: 100, recoverSec: 100, gapSec: 100 });
  assert.equal(sch.at(t0 - 1), null);
  const mid = sch.at(t0 + 50_000)!;
  assert.equal(mid.phase, 'developing');
  assert.ok(Math.abs(mid.factor - 0.5) < 1e-9);
  assert.equal(sch.at(t0 + 150_000)!.phase, 'present');
  assert.equal(sch.at(t0 + 150_000)!.factor, 1);
  assert.equal(sch.at(t0 + 250_000)!.phase, 'recovering');
  assert.equal(sch.at(t0 + 350_000), null, 'gap between scenarios');
  assert.equal(sch.at(t0 + 400_000 + 1)!.scenario.id, FAULT_SCENARIOS[1].id, 'next scenario follows');
  assert.equal(sch.at(t0 + sch.cycleMs * FAULT_SCENARIOS.length + 1)!.scenario.id, FAULT_SCENARIOS[0].id, 'and the list repeats');
});

test('an injected scenario moves the sensor toward its target, and only on its machine', () => {
  const t0 = Date.now();
  const scenario = FAULT_SCENARIOS[0]; // gearbox
  const sim = new Simulator({ seed: 7, scenarios: new ScenarioSchedule([scenario], t0, { rampSec: 1, holdSec: 100_000, recoverSec: 1, gapSec: 1 }) });
  let last: MachineReading[] = [];
  for (let i = 0; i < 200; i++) last = sim.step(2, new Date(t0 + 2000 + i * 2000));
  const gb = last.find((r) => r.machineId === 'GB-001')!;
  assert.ok((gb.values.rms as number) > 4.5, `rms ${gb.values.rms}`);
  assert.ok((gb.values.oil_temperature as number) > 68, `oil ${gb.values.oil_temperature}`);
  const motor = last.find((r) => r.machineId === 'MT-001')!;
  const mt = getMachine('MT-001')!;
  for (const s of mt.sensors) {
    const v = motor.values[s.key];
    if (typeof v === 'number') assert.ok(v <= s.normalMax * 1.15, `${s.key} stays near normal`);
  }
});

/* ----------------------------------------------------------------- alerts */

function health(machineId: string, findings: LiveHealth['findings'], score = 90): LiveHealth {
  return { machineId, score, status: score >= 80 ? 'normal' : score >= 60 ? 'warning' : 'critical', anomalyRate: 0, components: [], findings, ts: new Date().toISOString() };
}
const reading = (machineId: string, i: number): MachineReading => ({ machineId, ts: new Date(Date.now() + i * 2000).toISOString(), values: {}, state: 'running', dataMode: 'SIMULATION' } as unknown as MachineReading);
const vib = (severity: 'warning' | 'critical', value: number) => ({ detector: 'threshold', sensorKey: 'vibration', severity, value, reference: severity === 'critical' ? 7.1 : 4.5, message: `Vibration ${value} mm/s` });

test('alerts are raised after consecutive findings, escalate, and clear after a quiet period', () => {
  const eng = new AlertEngine();
  let changes = 0;
  eng.onChange(() => changes++);
  const before = listAlerts({ machineId: 'PM-001' }).length;
  let i = 0;
  for (; i < RAISE_AFTER - 1; i++) eng.process([reading('PM-001', i)], () => health('PM-001', [vib('warning', 5)]));
  assert.equal(listAlerts({ machineId: 'PM-001' }).length, before, 'not raised on a single blip');
  eng.process([reading('PM-001', i++)], () => health('PM-001', [vib('warning', 5.2)]));
  const raised = listAlerts({ machineId: 'PM-001', status: 'unresolved' });
  assert.equal(raised.length, 1);
  const a = raised[0];
  assert.equal(a.severity, 'warning');
  assert.equal(a.status, 'open');
  assert.equal(a.source, 'simulation');
  assert.match(a.suggestedAction, /\w/);
  assert.ok(changes >= 1);

  for (let k = 0; k < 3; k++) eng.process([reading('PM-001', i++)], () => health('PM-001', [vib('critical', 7.6)]));
  const up = getAlert(a.id)!;
  assert.equal(up.severity, 'critical', 'escalated');
  assert.equal(up.peakValue, 7.6);
  assert.ok(up.occurrences > RAISE_AFTER);
  assert.equal(listAlerts({ machineId: 'PM-001', status: 'unresolved' }).length, 1, 'one alert per condition');

  for (let k = 0; k < CLEAR_AFTER; k++) eng.process([reading('PM-001', i++)], () => health('PM-001', []));
  const cleared = getAlert(a.id)!;
  assert.equal(cleared.active, false);
  assert.ok(cleared.clearedAt);
  assert.equal(cleared.status, 'open', 'stays open until staff resolve it');
});

test('a low health score raises its own alert', () => {
  const eng = new AlertEngine();
  for (let i = 0; i < 4; i++) eng.process([reading('FN-001', i)], () => health('FN-001', [], 45));
  const a = listAlerts({ machineId: 'FN-001', status: 'unresolved' });
  assert.equal(a.length, 1);
  assert.equal(a[0].sensorKey, '*health');
});

/* ------------------------------------------------------------- priorities */

test('priority ranking follows the documented rules', () => {
  assert.equal(priorityLevel(70), 'urgent');
  assert.equal(priorityLevel(40), 'high');
  assert.equal(priorityLevel(20), 'medium');
  assert.equal(priorityLevel(5), 'low');
  const ranking = computePriorities((id) => (id === 'CNC-001' ? health('CNC-001', [], 30) : health(id, [], 100)));
  assert.equal(ranking.length, 13);
  assert.equal(ranking[0].machineId, 'CNC-001');
  assert.equal(ranking[0].rank, 1);
  assert.ok(ranking[0].reasons.some((r) => /health 30/i.test(r)), ranking[0].reasons.join('|'));
  const br = ranking.find((p) => p.machineId === 'BR-001')!;
  assert.ok(br.historical && br.historical.recentRate > 0.5, 'recorded PRONOSTIA degradation counts');
});

/* -------------------------------------------------------- rule-based agent */

test('machine resolution and intent detection for the example questions', () => {
  assert.deepEqual(resolveMachines('Why is Machine 2 showing unusual vibration?').ids, ['WT-002']);
  assert.deepEqual(resolveMachines('Compare the health of the two wind turbines').ids, ['WT-001', 'WT-002']);
  assert.deepEqual(resolveMachines('status of pm001 please').ids, ['PM-001']);
  assert.deepEqual(resolveMachines('how is it doing?', 'CP-001').ids, ['CP-001']);
  assert.equal(detectIntent('Which machine should be inspected first?', 0), 'priority');
  assert.equal(detectIntent('Compare the health of the two wind turbines', 2), 'compare');
  assert.equal(detectIntent('Generate a maintenance report', 1), 'report');
  assert.equal(detectIntent('Why is Machine 2 showing unusual vibration?', 1), 'explain');
});

test('rule-based answers are labelled and grounded in the data', () => {
  const first = ruleBasedAnswer('Which machine should be inspected first?');
  assert.equal(first.mode, 'rule_based');
  assert.match(first.notice!, /Rule-based/);
  assert.equal(first.priority.length, 13);
  assert.match(first.headline, new RegExp(first.priority[0].machineId));

  const why = ruleBasedAnswer('Why is Machine 2 showing unusual vibration?');
  assert.deepEqual(why.machineIds, ['WT-002']);
  // The live simulation is healthy here, so the answer must not claim unusual live vibration.
  assert.ok(why.summary.some((p) => /does not show unusual vibration/.test(p)), why.summary.join('\n'));
  assert.ok(why.evidence.some((e) => e.source === 'REPORTED'), 'previous analysis is shown as reported');
  assert.ok(why.limitations.some((l) => /simulation/i.test(l)));
  assert.ok(why.limitations.some((l) => /not confirmed|None is confirmed/i.test(l)));

  const cmp = ruleBasedAnswer('Compare the health of the two wind turbines');
  assert.equal(cmp.intent, 'compare');
  assert.deepEqual([...cmp.machineIds].sort(), ['WT-001', 'WT-002']);
  assert.equal(cmp.priority.length, 2);

  const cond = ruleBasedAnswer('Analyse the current condition of WT-002 and recommend maintenance actions');
  assert.ok(!cond.summary.some((p) => /no current sensor/.test(p)), '"current condition" is not about electrical current');
  const amps = ruleBasedAnswer('Is the current of WT-002 too high?');
  assert.ok(amps.summary.some((p) => /no current sensor/.test(p)));

  const br = ruleBasedAnswer('Generate a maintenance report for the bearing test rig');
  assert.equal(br.intent, 'report');
  assert.ok(!br.possibleCauses.some((c) => /gear/i.test(c.cause)), 'no gear causes on a rig without gears');
});

test('every live evidence value matches the simulator reading it cites', () => {
  for (const id of ['PM-001', 'GB-001', 'WT-001']) {
    const r = simulator.latest(id)!;
    const m = getMachine(id)!;
    for (const e of runTool('get_machine_status', { machine_id: id }).evidence) {
      if (!e.sensorKey) continue;
      const s = m.sensors.find((x) => x.key === e.sensorKey)!;
      const v = r.values[s.key] as number;
      assert.ok(Math.abs(parseFloat(e.value) - v) <= Math.max(1, Math.abs(v)) * 0.01, `${id}.${s.key}: ${e.value} vs ${v}`);
    }
  }
});

test('public examples are rule-based and carry no operator content', () => {
  const ex = publicExamples();
  assert.equal(ex.length, 3);
  for (const a of ex) {
    assert.equal(a.mode, 'rule_based');
    assert.ok(!a.steps.some((s) => s.step === 'Operator report'));
  }
});

test('ask rate limit', () => {
  const t = 5_000_000;
  for (let i = 0; i < ASK_LIMIT.count; i++) assert.ok(allowAsk('rl-user', t + i));
  assert.equal(allowAsk('rl-user', t + ASK_LIMIT.count), false);
  assert.ok(allowAsk('rl-user', t + ASK_LIMIT.windowMs + 10), 'allowed again after the window');
});

/* --------------------------------------------------------- language model */

type Block = Anthropic.Beta.Messages.BetaContentBlock;
function fakeClient(script: Array<(params: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming) => { content: unknown[]; stop_reason: string }>) {
  const calls: Anthropic.Beta.Messages.MessageCreateParamsNonStreaming[] = [];
  const client: MessagesClient = {
    beta: {
      messages: {
        async create(params) {
          calls.push(structuredClone(params));
          const next = script[calls.length - 1];
          if (!next) throw new Error('script exhausted');
          const r = next(params);
          return { id: `msg_${calls.length}`, type: 'message', role: 'assistant', model: params.model, content: r.content as Block[], stop_reason: r.stop_reason, stop_sequence: null, usage: {} } as unknown as Anthropic.Beta.Messages.BetaMessage;
        },
      },
    },
  };
  return { client, calls };
}
const toolUse = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input });
const goodSubmission = {
  headline: 'PM-001 shows no abnormal readings.',
  summary: ['All sensors are within their normal ranges.'],
  possible_causes: [],
  recommendations: [{ machine_id: 'PM-001', action: 'Continue routine monitoring.', priority: 'low', type: 'inspection' }],
  limitations: ['Based on simulated data.'],
};

test('language model loop: tools run on the server, evidence comes from tool results', async () => {
  const { client, calls } = fakeClient([
    () => ({ content: [{ type: 'text', text: 'Checking the pump.' }, toolUse('t1', 'get_machine_status', { machine_id: 'PM-001' })], stop_reason: 'tool_use' }),
    () => ({ content: [toolUse('t2', 'get_machine_status', { machine_id: 'XX-999' })], stop_reason: 'tool_use' }),
    () => ({ content: [toolUse('t3', 'submit_answer', { ...goodSubmission, recommendations: [{ ...goodSubmission.recommendations[0], machine_id: 'NOPE' }] })], stop_reason: 'tool_use' }),
    () => ({ content: [toolUse('t4', 'submit_answer', goodSubmission)], stop_reason: 'tool_use' }),
  ]);
  const a = await llmAnswer('How is the centrifugal pump?', null, client);
  assert.equal(a.mode, 'llm');
  assert.equal(a.headline, goodSubmission.headline);
  assert.deepEqual(a.machineIds, ['PM-001']);
  assert.equal(calls.length, 4);

  const first = calls[0];
  assert.equal(first.model, 'claude-opus-5-5');
  assert.deepEqual(first.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(first.fallbacks, 'default');
  assert.ok(first.tools!.some((t) => 'name' in t && t.name === 'submit_answer'));

  // The assistant turn is sent back unchanged, then the tool result with the same id.
  const second = calls[1].messages;
  assert.equal(second[1].role, 'assistant');
  assert.deepEqual((second[1].content as Array<{ type: string }>).map((b) => b.type), ['text', 'tool_use']);
  const result = (second[2].content as Array<{ type: string; tool_use_id: string; is_error?: boolean }>)[0];
  assert.equal(result.type, 'tool_result');
  assert.equal(result.tool_use_id, 't1');
  assert.ok(!result.is_error);
  // Unknown machine and invalid submission come back as errors the model can correct.
  assert.equal((calls[2].messages.at(-1)!.content as Array<{ is_error?: boolean }>)[0].is_error, true);
  assert.equal((calls[3].messages.at(-1)!.content as Array<{ is_error?: boolean }>)[0].is_error, true);

  const toolEvidence = runTool('get_machine_status', { machine_id: 'PM-001' }).evidence.map((e) => e.label);
  for (const e of a.evidence) assert.ok(toolEvidence.includes(e.label), `evidence "${e.label}" comes from a tool`);
  assert.ok(a.limitations.some((l) => /simulation/i.test(l)), 'required limitations are always added');
});

test('a refusal or failure falls back to the labelled rule-based answer', async () => {
  const refuse = fakeClient([() => ({ content: [], stop_reason: 'refusal' })]);
  await assert.rejects(llmAnswer('Which machine first?', null, refuse.client), LlmUnavailableError);
  const viaAsk = await ask('Which machine should be inspected first?', null, fakeClient([() => ({ content: [], stop_reason: 'refusal' })]).client);
  assert.equal(viaAsk.mode, 'rule_based');
  assert.match(viaAsk.notice!, /declined/);
  const broken = await ask('Which machine should be inspected first?', null, fakeClient([() => { throw new Error('network down'); }]).client);
  assert.equal(broken.mode, 'rule_based');
  assert.match(broken.notice!, /could not be reached/);
});

/* ---------------------------------------------------------------- reports */

test('report on recorded data uses only the dataset and renders to PDF', async () => {
  const r = historicalReport('BR-001', 'pronostia-b11', undefined, engineerUser);
  assert.equal(r.dataSource.mode, 'HISTORICAL_REPLAY');
  assert.equal(r.dataSource.datasetId, 'pronostia-b11');
  assert.ok(r.anomalies.length > 0);
  assert.ok(r.evidence.every((e) => e.source === 'HISTORICAL' || e.source === 'REPORTED'));
  assert.equal(r.kpis.length, getMachine('BR-001')!.sensors.length);
  const early = historicalReport('BR-001', 'pronostia-b11', 100, engineerUser);
  assert.ok((early.health.score ?? 0) > (r.health.score ?? 0), 'earlier in the test the bearing is healthier');
  const pdf = await renderReportPdf(r);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 3000);
  assert.equal(pdfText('≈ 3σ → ≥ 5 ✗'), '~ 3sd -> >= 5 ?');
  assert.throws(() => historicalReport('WT-001', 'pronostia-b11', undefined, engineerUser), /Dataset not found/);
});

/* -------------------------------------------------------------------- API */

test('AI and maintenance routes enforce permissions on the server', async () => {
  const op = await login('operator@demo.local');
  assert.equal((await request(app).post('/api/ai/ask').send({ question: 'Which machine first?' })).status, 401);
  assert.equal((await request(app).post('/api/ai/ask').set('Authorization', `Bearer ${op}`).send({ question: 'Which machine first?' })).status, 403);
  assert.equal((await request(app).get('/api/alerts')).status, 401);
  assert.equal((await request(app).get('/api/alerts').set('Authorization', `Bearer ${op}`)).status, 200);
  assert.equal((await request(app).get('/api/tasks').set('Authorization', `Bearer ${op}`)).status, 403);
  assert.equal((await request(app).get('/api/reports').set('Authorization', `Bearer ${op}`)).status, 403);
  assert.equal((await request(app).get('/api/alerts/summary')).status, 200, 'counts are public');
  assert.equal((await request(app).get('/api/ai/examples')).status, 200, 'examples are public');
  assert.equal((await request(app).get('/api/compare?a=WT-001&b=WT-002')).status, 401);
});

test('alert workflow: operator reports, engineer acknowledges, task completion resolves it', async () => {
  const op = await login('operator@demo.local');
  const eng = await login('engineer@demo.local');
  const rep = await request(app).post('/api/alerts/report').set('Authorization', `Bearer ${op}`).send({ machineId: 'CV-001', description: 'Belt squeals at start-up', severity: 'warning' });
  assert.equal(rep.status, 201);
  const id = rep.body.id;
  assert.equal(rep.body.source, 'operator');
  assert.equal((await request(app).post(`/api/alerts/${id}/acknowledge`).set('Authorization', `Bearer ${op}`).send({})).status, 403);

  const ack = await request(app).post(`/api/alerts/${id}/acknowledge`).set('Authorization', `Bearer ${eng}`).send({ note: 'Will check' });
  assert.equal(ack.status, 200);
  assert.equal(ack.body.status, 'acknowledged');
  assert.equal((await request(app).post(`/api/alerts/${id}/acknowledge`).set('Authorization', `Bearer ${eng}`).send({})).status, 409);

  const staff = await request(app).get('/api/staff').set('Authorization', `Bearer ${eng}`);
  const tech = staff.body.find((u: { role: string }) => u.role === 'operator');
  assert.ok(tech && !('email' in tech), 'staff list has no e-mail addresses');
  const task = await request(app).post(`/api/alerts/${id}/task`).set('Authorization', `Bearer ${eng}`).send({ assigneeId: tech.id, dueDate: '2027-01-10' });
  assert.equal(task.status, 201);
  assert.equal(task.body.alertId, id);
  assert.equal(task.body.origin, 'alert');
  assert.equal((await request(app).post(`/api/alerts/${id}/task`).set('Authorization', `Bearer ${eng}`).send({})).status, 409);

  const tid = task.body.id;
  assert.equal((await request(app).patch(`/api/tasks/${tid}`).set('Authorization', `Bearer ${eng}`).send({ status: 'in_progress' })).body.startedAt !== null, true);
  assert.equal((await request(app).patch(`/api/tasks/${tid}`).set('Authorization', `Bearer ${eng}`).send({ status: 'completed' })).status, 400, 'findings are required');
  await request(app).post(`/api/tasks/${tid}/notes`).set('Authorization', `Bearer ${eng}`).send({ text: 'Belt tension low' }).expect(201);
  const done = await request(app).patch(`/api/tasks/${tid}`).set('Authorization', `Bearer ${eng}`).send({ status: 'completed', findings: 'Belt re-tensioned' });
  assert.equal(done.status, 200);
  assert.equal(done.body.completedBy, 'Demo Maintenance Engineer');

  const detail = await request(app).get(`/api/alerts/${id}`).set('Authorization', `Bearer ${eng}`);
  assert.equal(detail.body.alert.status, 'resolved');
  assert.match(detail.body.alert.resolution, /Belt re-tensioned/);
  assert.equal(detail.body.notes.length, 1);
  const tdetail = await request(app).get(`/api/tasks/${tid}`).set('Authorization', `Bearer ${eng}`);
  assert.equal(tdetail.body.notes[0].text, 'Belt tension low');
});

test('ask, report and PDF over HTTP', async () => {
  const eng = await login('engineer@demo.local');
  const a = await request(app).post('/api/ai/ask').set('Authorization', `Bearer ${eng}`).send({ question: 'What maintenance actions do you recommend for the centrifugal pump?' });
  assert.equal(a.status, 200);
  assert.equal(a.body.mode, 'rule_based');
  assert.deepEqual(a.body.machineIds, ['PM-001']);
  const r = await request(app).post('/api/reports').set('Authorization', `Bearer ${eng}`).send({ machineId: 'PM-001', answerId: a.body.id });
  assert.equal(r.status, 201);
  assert.equal(r.body.dataSource.mode, 'SIMULATION');
  assert.equal(r.body.narrative.split('\n\n')[0], a.body.headline, 'report is written from the answer the user saw');
  const list = await request(app).get('/api/reports?machineId=PM-001').set('Authorization', `Bearer ${eng}`);
  assert.ok(list.body.some((x: { id: string }) => x.id === r.body.id));
  const pdf = await request(app).get(`/api/reports/${r.body.id}/pdf`).set('Authorization', `Bearer ${eng}`).buffer(true).parse((res, cb) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.equal((pdf.body as Buffer).subarray(0, 5).toString(), '%PDF-');
});

test('comparison explains incompatible metrics', async () => {
  const eng = await login('engineer@demo.local');
  const wt = await request(app).get('/api/compare?a=WT-001&b=WT-002').set('Authorization', `Bearer ${eng}`);
  assert.equal(wt.status, 200);
  const rms = wt.body.metrics.find((m: { key: string }) => m.key === 'vibration_rms');
  assert.equal(rms.comparable, true);
  assert.match(rms.note, /Unit not specified/);
  assert.equal(wt.body.a.historical.length, 1);
  const mixed = await request(app).get('/api/compare?a=PM-001&b=WT-001').set('Authorization', `Bearer ${eng}`);
  assert.ok(mixed.body.metrics.every((m: { comparable: boolean }) => !m.comparable));
  assert.ok(mixed.body.metrics.some((m: { note: string }) => /different measurement/.test(m.note)));
  assert.equal((await request(app).get('/api/compare?a=PM-001&b=PM-001').set('Authorization', `Bearer ${eng}`)).status, 400);
});
