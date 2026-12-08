import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { computeHealth, getMachine } from '@dt/shared';
import request from 'supertest';
import { createApp } from '../src/app';
import { seedUsers } from '../src/auth/users';
import { config } from '../src/config';
import { openDb } from '../src/db';
import { getState, resetStates, setOperatingState } from '../src/machines/stateStore';
import { persistStates, restoreStates } from '../src/machines/persist';

before(() => {
  openDb(':memory:');
  seedUsers('test-pass');
});

test('simulated operating states are restored after a restart', () => {
  const stop = persistStates();
  setOperatingState('MT-001', 'stopped', 'Simulated: stop approved (test)');
  setOperatingState('HP-001', 'running', 'Simulated: start approved (test)');
  stop();
  resetStates(); // what a server restart does
  assert.equal(getState('MT-001')!.state, 'running');
  assert.equal(getState('HP-001')!.state, 'stopped');
  assert.equal(restoreStates(), 2);
  assert.equal(getState('MT-001')!.state, 'stopped');
  assert.equal(getState('MT-001')!.note, 'Simulated: stop approved (test)');
  assert.equal(getState('HP-001')!.state, 'running');
  assert.equal(getState('HP-001')!.rpm > 0, true);
});

test('a machine that is not running gets no health score', () => {
  const m = getMachine('MT-001')!;
  const values = Object.fromEntries(m.sensors.map((s) => [s.key, s.nominal]));
  const ctx = { relations: [] } as unknown as Parameters<typeof computeHealth>[4];
  assert.equal(computeHealth(m, values, 'running', 0, ctx).score, 100);
  for (const st of ['stopped', 'paused', 'offline'] as const) {
    const h = computeHealth(m, values, st, 0, ctx);
    assert.equal(h.score, null, st);
    assert.equal(h.status, 'unavailable', st);
  }
});

test('the sign-in page lists the shared demo logins only when the site publishes them', async () => {
  const app = createApp();
  const on = await request(app).get('/api/auth/config').expect(200);
  assert.equal(on.body.demoLogins.password, config.demoPassword);
  assert.deepEqual(on.body.demoLogins.accounts.map((a: { role: string }) => a.role), ['operator', 'engineer', 'supervisor', 'admin']);
  const before = config.publicDemoLogins;
  config.publicDemoLogins = false;
  const off = await request(app).get('/api/auth/config').expect(200);
  config.publicDemoLogins = before;
  assert.equal(off.body.demoLogins, null);
  assert.equal(off.body.staffLoginEnabled, true);
});

test('on a public demo the shared demo accounts cannot be changed or locked out', async () => {
  const app = createApp();
  const prev = config.publicDemoLogins;
  config.publicDemoLogins = true;
  try {
    const login = (email: string, password = 'test-pass') => request(app).post('/api/auth/login').send({ email, password });
    // Wrong passwords never lock a shared account whose password is public.
    for (let i = 0; i < 7; i++) await login('operator@demo.local', 'wrong-password').expect(401);
    const op = await login('operator@demo.local').expect(200);
    const admin = (await login('admin@demo.local').expect(200)).body.token as string;
    const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

    await request(app).post('/api/auth/password').set(auth(op.body.token)).send({ current: 'test-pass', next: 'something-new' }).expect(403);
    await request(app).patch('/api/admin/users/u-operator').set(auth(admin)).send({ active: false }).expect(403);
    await request(app).post('/api/admin/users/u-engineer/password').set(auth(admin)).send({ password: 'something-new' }).expect(403);

    // Accounts a visitor creates are still fully manageable.
    const made = await request(app).post('/api/admin/users').set(auth(admin))
      .send({ name: 'Test Person', email: 'person@example.org', role: 'operator', password: 'first-pass-1', machineAccess: null }).expect(201);
    await request(app).patch(`/api/admin/users/${made.body.id}`).set(auth(admin)).send({ role: 'engineer' }).expect(200);
  } finally {
    config.publicDemoLogins = prev;
  }
});

test('supervisors and admins apply start/pause directly; operators and visitors cannot', async () => {
  const app = createApp();
  const tok = async (email: string) => (await request(app).post('/api/auth/login').send({ email, password: 'test-pass' }).expect(200)).body.token as string;
  const sup = await tok('supervisor@demo.local');
  const op = await tok('operator@demo.local');
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  await request(app).post('/api/controls/direct').send({ machineId: 'CV-001', action: 'pause' }).expect(401);
  await request(app).post('/api/controls/direct').set(auth(op)).send({ machineId: 'CV-001', action: 'pause' }).expect(403);

  const paused = await request(app).post('/api/controls/direct').set(auth(sup)).send({ machineId: 'CV-001', action: 'pause' }).expect(201);
  assert.equal(paused.body.status, 'completed');
  assert.equal(paused.body.decidedById, paused.body.requestedById);
  assert.ok(paused.body.decidedById);
  assert.equal(getState('CV-001')!.state, 'paused');
  assert.equal(getState('CV-001')!.rpm, 0);

  // Pausing again is not allowed from the paused state.
  await request(app).post('/api/controls/direct').set(auth(sup)).send({ machineId: 'CV-001', action: 'pause' }).expect(409);
  await request(app).post('/api/controls/direct').set(auth(sup)).send({ machineId: 'CV-001', action: 'start' }).expect(201);
  assert.equal(getState('CV-001')!.state, 'running');

  const audit = await request(app).get('/api/audit?action=control.direct').set(auth(sup)).expect(200);
  assert.ok(audit.body.length >= 2);
});
