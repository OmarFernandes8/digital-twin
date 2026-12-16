import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSensor, getMachine } from '@dt/shared';
import request from 'supertest';
import { createApp } from '../src/app';
import { seedUsers } from '../src/auth/users';
import { openDb } from '../src/db';
import { loadLimitOverrides } from '../src/limits';

before(() => {
  openDb(':memory:');
  seedUsers('test-pass');
});

test('administrators set expert warning limits that apply live; others cannot', async () => {
  const app = createApp();
  const tok = async (email: string) => (await request(app).post('/api/auth/login').send({ email, password: 'test-pass' }).expect(200)).body.token as string;
  const admin = await tok('admin@demo.local');
  const eng = await tok('engineer@demo.local');
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const url = '/api/limits/MT-001/temperature';
  const body = { direction: 'high', warnHigh: 85, critHigh: 95, reason: 'Class F insulation: manufacturer recommends 85 °C alarm' };
  const temp = () => getMachine('MT-001')!.sensors.find((s) => s.key === 'temperature')!;

  assert.equal(temp().thresholds!.warnHigh, 110);
  assert.equal(evaluateSensor(temp(), 90), 'normal');

  await request(app).put(url).send(body).expect(401);
  await request(app).put(url).set(auth(eng)).send(body).expect(403);
  await request(app).put(url).set(auth(admin)).send({ ...body, critHigh: 80 }).expect(400);
  await request(app).put(url).set(auth(admin)).send({ ...body, reason: '' }).expect(400);
  await request(app).put('/api/limits/MT-001/nope').set(auth(admin)).send(body).expect(404);

  const saved = await request(app).put(url).set(auth(admin)).send(body).expect(200);
  assert.equal(saved.body.thresholds.warnHigh, 85);
  assert.equal(saved.body.updatedBy, 'Demo Administrator');
  // Applied at once to the catalogue that the live checks and health score read.
  assert.equal(evaluateSensor(temp(), 90), 'warning');
  assert.equal(evaluateSensor(temp(), 96), 'critical');

  const pub = await request(app).get('/api/limits').expect(200);
  assert.equal(pub.body.length, 1);
  const hist = await request(app).get('/api/limits/history').set(auth(admin)).expect(200);
  assert.equal(hist.body[0].action, 'limits.update');

  // Survives a restart (reloaded from the database).
  temp().thresholds = { direction: 'high', warnHigh: 110, critHigh: 130 };
  loadLimitOverrides();
  assert.equal(temp().thresholds!.warnHigh, 85);

  await request(app).delete(url).set(auth(admin)).expect(204);
  assert.equal(temp().thresholds!.warnHigh, 110);
  await request(app).delete(url).set(auth(admin)).expect(404);
});
