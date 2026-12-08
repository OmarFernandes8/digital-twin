import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app';
import { openDb, getDb } from '../src/db';
import { seedUsers } from '../src/auth/users';
import { config } from '../src/config';
import { getState, setOperatingState } from '../src/machines/stateStore';
import { ScenarioDirector, ScenarioSchedule, FAULT_SCENARIOS, DEMO_SCENARIOS } from '../src/simulation/scenarios';
import { Simulator } from '../src/simulation/engine';
import { getMachine } from '@dt/shared';

const PASSWORD = 'test-pass';
const app = createApp();
const tokens: Record<string, string> = {};

before(async () => {
  process.env.SIM_RESTART_DELAY_MS = '150';
  // These tests change the demo accounts, which a public demo keeps read-only.
  config.publicDemoLogins = false;
  openDb(':memory:');
  seedUsers(PASSWORD);
  for (const r of ['operator', 'engineer', 'supervisor', 'admin']) tokens[r] = await login(`${r}@demo.local`);
});

async function login(email: string, password = PASSWORD): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `${email}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}
const as = (role: string) => ({ Authorization: `Bearer ${tokens[role]}` });

/* ---------------------------------------------------------------- controls */

test('an operator request changes nothing until a supervisor approves it', async () => {
  setOperatingState('MT-001', 'running');
  const r = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'MT-001', action: 'stop', reason: 'Bearing noise reported' }).expect(201);
  assert.equal(r.body.status, 'pending');
  assert.equal(getState('MT-001')!.state, 'running', 'a pending request does not change the machine');

  // A second request for the same machine is refused while one is open.
  await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'MT-001', action: 'pause', reason: 'Duplicate' }).expect(409);
  // Operators cannot approve, and visitors cannot see requests.
  await request(app).post(`/api/controls/${r.body.id}/approve`).set(as('operator')).send({}).expect(403);
  await request(app).post(`/api/controls/${r.body.id}/approve`).send({}).expect(401);
  await request(app).get('/api/controls').expect(401);

  const summary = await request(app).get('/api/controls/summary').set(as('supervisor')).expect(200);
  assert.equal(summary.body.pending, 1);

  const ok = await request(app).post(`/api/controls/${r.body.id}/approve`).set(as('supervisor')).send({ comment: 'Agreed' }).expect(200);
  assert.equal(ok.body.status, 'completed');
  assert.equal(ok.body.decidedByName, 'Demo Supervisor');
  assert.match(ok.body.result, /running to stopped/);
  assert.equal(getState('MT-001')!.state, 'stopped');
  assert.match(getState('MT-001')!.note ?? '', /^Simulated/);

  // Deciding twice is refused.
  await request(app).post(`/api/controls/${r.body.id}/reject`).set(as('admin')).send({ comment: 'too late' }).expect(409);

  const decisions = getDb().prepare('SELECT * FROM approval_decisions WHERE request_id = ?').all(r.body.id);
  assert.equal(decisions.length, 1);
});

test('nobody approves their own request, and rejections need a reason', async () => {
  setOperatingState('PM-001', 'running');
  const r = await request(app).post('/api/controls').set(as('supervisor')).send({ machineId: 'PM-001', action: 'pause', reason: 'Check the seal' }).expect(201);
  const self = await request(app).post(`/api/controls/${r.body.id}/approve`).set(as('supervisor')).send({}).expect(403);
  assert.match(self.body.error, /own request/);
  await request(app).post(`/api/controls/${r.body.id}/reject`).set(as('admin')).send({}).expect(400);
  const rej = await request(app).post(`/api/controls/${r.body.id}/reject`).set(as('admin')).send({ comment: 'Production run in progress' }).expect(200);
  assert.equal(rej.body.status, 'rejected');
  assert.equal(getState('PM-001')!.state, 'running', 'a rejected request leaves the machine unchanged');
});

test('invalid transitions and machines outside an operator’s access are refused', async () => {
  setOperatingState('CV-001', 'running');
  const startRunning = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'CV-001', action: 'start', reason: 'Already running' }).expect(409);
  assert.match(startRunning.body.error, /not available while the machine is running/);
  // The demo operator may control MT, CV, PM, CP and GB only.
  const denied = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'WT-001', action: 'stop', reason: 'High vibration' }).expect(403);
  assert.match(denied.body.error, /control access/);
  // Engineers have no control permission.
  await request(app).post('/api/controls').set(as('engineer')).send({ machineId: 'CV-001', action: 'stop', reason: 'x'.repeat(5) }).expect(403);
  await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'NOPE', action: 'stop', reason: 'abc' }).expect(404);
  await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'CV-001', action: 'explode', reason: 'abc' }).expect(400);
});

test('an approved request fails safely if the machine changed state meanwhile', async () => {
  setOperatingState('CP-001', 'running');
  const r = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'CP-001', action: 'pause', reason: 'Inspect filter' }).expect(201);
  setOperatingState('CP-001', 'stopped');
  const ok = await request(app).post(`/api/controls/${r.body.id}/approve`).set(as('supervisor')).send({}).expect(200);
  assert.equal(ok.body.status, 'failed');
  assert.equal(getState('CP-001')!.state, 'stopped');
});

test('restart stops the simulated machine, then runs it again and completes', async () => {
  setOperatingState('GB-001', 'running');
  const r = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'GB-001', action: 'restart', reason: 'Clear a sensor fault' }).expect(201);
  const ok = await request(app).post(`/api/controls/${r.body.id}/approve`).set(as('admin')).send({}).expect(200);
  assert.equal(ok.body.status, 'approved');
  assert.equal(getState('GB-001')!.state, 'stopped');
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(getState('GB-001')!.state, 'running');
  const done = await request(app).get(`/api/controls/${r.body.id}`).set(as('supervisor')).expect(200);
  assert.equal(done.body.status, 'completed');
});

test('requesters see only their own requests and may cancel them', async () => {
  setOperatingState('PM-001', 'running');
  const r = await request(app).post('/api/controls').set(as('operator')).send({ machineId: 'PM-001', action: 'stop', reason: 'Leak at the gland' }).expect(201);
  const mine = await request(app).get('/api/controls').set(as('operator')).expect(200);
  assert.ok(mine.body.every((x: { requestedById: string }) => x.requestedById === 'u-operator'));
  const all = await request(app).get('/api/controls').set(as('supervisor')).expect(200);
  assert.ok(all.body.some((x: { requestedById: string }) => x.requestedById === 'u-supervisor'));
  // A supervisor's own request is hidden from the operator.
  const sup = all.body.find((x: { requestedById: string }) => x.requestedById === 'u-supervisor');
  await request(app).get(`/api/controls/${sup.id}`).set(as('operator')).expect(404);
  const c = await request(app).post(`/api/controls/${r.body.id}/cancel`).set(as('operator')).expect(200);
  assert.equal(c.body.status, 'cancelled');
});

/* ------------------------------------------------------------------- audit */

test('every control step and sign-in is in the audit log, which supervisors can read', async () => {
  await request(app).get('/api/audit').set(as('operator')).expect(403);
  const res = await request(app).get('/api/audit?limit=500').set(as('supervisor')).expect(200);
  const actions = new Set(res.body.map((e: { action: string }) => e.action));
  for (const a of ['auth.login', 'control.request', 'control.approve', 'control.reject', 'control.complete', 'control.failed', 'control.cancel']) {
    assert.ok(actions.has(a), `missing ${a}`);
  }
  const mt = await request(app).get('/api/audit?machineId=MT-001').set(as('admin')).expect(200);
  assert.ok(mt.body.length >= 3 && mt.body.every((e: { summary: string }) => /MT-001/.test(e.summary)));
  const activity = await request(app).get('/api/staff/activity').set(as('supervisor')).expect(200);
  const op = activity.body.find((a: { userId: string }) => a.userId === 'u-operator');
  assert.ok(op.actions7d > 0 && op.lastLoginAt);
  await request(app).get('/api/staff/activity').set(as('engineer')).expect(403);
});

/* ------------------------------------------------------------------- users */

test('admins manage users; role changes revoke old tokens; the last admin is protected', async () => {
  await request(app).post('/api/admin/users').set(as('supervisor')).send({}).expect(403);
  const created = await request(app).post('/api/admin/users').set(as('admin'))
    .send({ name: 'New Operator', email: 'new.op@test.local', role: 'operator', password: 'longenough', machineAccess: ['MT-001'] }).expect(201);
  assert.deepEqual(created.body.machineAccess, ['MT-001']);
  assert.equal(created.body.passwordHash, undefined);
  await request(app).post('/api/admin/users').set(as('admin'))
    .send({ name: 'Dup', email: 'NEW.OP@test.local', role: 'operator', password: 'longenough' }).expect(409);

  const tok = await login('new.op@test.local', 'longenough');
  const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok}`).expect(200);
  assert.deepEqual(me.body.user.machineAccess, ['MT-001']);
  await request(app).post('/api/controls').set('Authorization', `Bearer ${tok}`).send({ machineId: 'PM-001', action: 'stop', reason: 'Not mine' }).expect(403);

  await request(app).patch(`/api/admin/users/${created.body.id}`).set(as('admin')).send({ role: 'engineer' }).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok}`).expect(401);

  await request(app).patch(`/api/admin/users/${created.body.id}`).set(as('admin')).send({ active: false }).expect(200);
  const inactive = await request(app).post('/api/auth/login').send({ email: 'new.op@test.local', password: 'longenough' });
  assert.equal(inactive.status, 401);

  const self = await request(app).patch('/api/admin/users/u-admin').set(as('admin')).send({ role: 'operator' }).expect(400);
  assert.match(self.body.error, /your own/);
  await request(app).patch('/api/admin/users/u-admin').set(as('admin')).send({ machineAccess: ['NOPE'] }).expect(400);

  const users = await request(app).get('/api/admin/users').set(as('admin')).expect(200);
  assert.ok(users.body.every((u: Record<string, unknown>) => !('password_hash' in u) && !('passwordHash' in u)));
});

test('password change and reset sign out old sessions; repeated failures lock sign-in', async () => {
  const tok = await login('engineer@demo.local');
  await request(app).post('/api/auth/password').set('Authorization', `Bearer ${tok}`).send({ current: 'wrong', next: 'anotherpass' }).expect(403);
  await request(app).post('/api/auth/password').set('Authorization', `Bearer ${tok}`).send({ current: PASSWORD, next: 'short' }).expect(400);
  const ch = await request(app).post('/api/auth/password').set('Authorization', `Bearer ${tok}`).send({ current: PASSWORD, next: 'anotherpass' }).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tok}`).expect(401);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ch.body.token}`).expect(200);
  await request(app).post('/api/admin/users/u-engineer/password').set(as('admin')).send({ password: PASSWORD + 'x' }).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${ch.body.token}`).expect(401);

  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').send({ email: 'lock@test.local', password: 'nope' }).expect(401);
  await request(app).post('/api/auth/login').send({ email: 'lock@test.local', password: 'nope' }).expect(429);
});

/* -------------------------------------------------------------- scenarios */

test('scenario selector: permission, manual run, stop with recovery, and settings', async () => {
  await request(app).get('/api/scenarios').set(as('operator')).expect(403);
  const list = await request(app).get('/api/scenarios').set(as('supervisor')).expect(200);
  for (const id of ['motor-overheating', 'turbine-vibration', 'pump-pressure-drop', 'compressor-vibration', 'conveyor-overcurrent']) {
    assert.ok(list.body.scenarios.some((s: { id: string }) => s.id === id), id);
  }
  setOperatingState('MT-001', 'stopped');
  await request(app).post('/api/scenarios/motor-overheating/start').set(as('supervisor')).expect(409);
  setOperatingState('MT-001', 'running');
  const started = await request(app).post('/api/scenarios/motor-overheating/start').set(as('supervisor')).expect(200);
  assert.equal(started.body.active.id, 'motor-overheating');
  assert.equal(started.body.active.manual, true);
  const stopped = await request(app).post('/api/scenarios/stop').set(as('supervisor')).expect(200);
  assert.equal(stopped.body.active.phase, 'recovering');

  await request(app).patch('/api/settings').set(as('supervisor')).send({ autoFaults: false }).expect(403);
  await request(app).patch('/api/settings').set(as('admin')).send({ bogus: 1 }).expect(400);
  const s = await request(app).patch('/api/settings').set(as('admin')).send({ autoFaults: false, aiMode: 'rules' }).expect(200);
  assert.deepEqual(s.body, { autoFaults: false, aiMode: 'rules' });
  const st = await request(app).get('/api/ai/status').set(as('admin')).expect(200);
  assert.equal(st.body.mode, 'rule_based');
});

test('scenario director: manual runs override the cycle and the new scenarios move their sensors', () => {
  const t0 = 1_000_000;
  const d = new ScenarioDirector(new ScenarioSchedule(FAULT_SCENARIOS, t0, { rampSec: 10, holdSec: 10, recoverSec: 10, gapSec: 10 }), true);
  assert.equal(d.at(t0 + 15_000)?.scenario.id, FAULT_SCENARIOS[0].id);
  d.run('conveyor-overcurrent', 'Tester', t0 + 15_000, { rampSec: 10, holdSec: 10, recoverSec: 10, gapSec: 0 });
  const a = d.at(t0 + 25_000)!;
  assert.equal(a.scenario.id, 'conveyor-overcurrent');
  assert.equal(a.factor, 1);
  assert.ok(d.stop(t0 + 26_000));
  assert.equal(d.at(t0 + 31_000)?.phase, 'recovering');
  assert.equal(d.at(t0 + 40_000)?.manual, undefined, 'after recovery the automatic cycle resumes');
  d.autoEnabled = false;
  assert.equal(d.at(t0 + 40_000), null);

  // Each demonstration scenario pushes its first sensor past the warning limit, and turbine RMS scales up.
  for (const sc of DEMO_SCENARIOS) {
    setOperatingState(sc.machineId, 'running');
    const machine = getMachine(sc.machineId)!;
    const sim = new Simulator({ seed: 7, machines: [machine], scenarios: new ScenarioSchedule([sc], 0, { rampSec: 1, holdSec: 10_000, recoverSec: 1, gapSec: 0 }) });
    const base = new Simulator({ seed: 7, machines: [machine] });
    let r = sim.step(2, new Date(0));
    let b = base.step(2, new Date(0));
    for (let i = 1; i < 400; i++) { r = sim.step(2, new Date(i * 2000)); b = base.step(2, new Date(i * 2000)); }
    const e = sc.effects[0];
    const v = r[0].values[e.sensorKey] as number;
    const s = machine.sensors.find((x) => x.key === e.sensorKey)!;
    if (e.scale) {
      assert.ok(v > (b[0].values[e.sensorKey] as number) * 1.8, `${sc.id}: ${v} vs ${b[0].values[e.sensorKey]}`);
    } else if (s.thresholds?.direction === 'low') {
      assert.ok(v < s.thresholds.warnLow!, `${sc.id}: ${e.sensorKey}=${v}`);
    } else {
      assert.ok(v > s.thresholds!.warnHigh!, `${sc.id}: ${e.sensorKey}=${v}`);
    }
  }
});
