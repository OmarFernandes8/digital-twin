import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app';
import { seedUsers } from '../src/auth/users';
import { openDb } from '../src/db';

const PASSWORD = 'test-password';
const app = createApp();

before(() => {
  openDb(':memory:');
  seedUsers(PASSWORD);
});

async function login(email: string): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200);
  return res.body.token;
}

test('public visitors can load the site with all 13 machines', async () => {
  const res = await request(app).get('/api/site');
  assert.equal(res.status, 200);
  assert.equal(res.body.machines.length, 13);
  assert.equal(res.body.states.length, 13);
  const ids = new Set(res.body.machines.map((m: { id: string }) => m.id));
  assert.equal(ids.size, 13, 'machine ids are unique');
});

test('each machine type has its own sensor set', async () => {
  const res = await request(app).get('/api/site');
  const motor = res.body.machines.find((m: { id: string }) => m.id === 'MT-001');
  const pump = res.body.machines.find((m: { id: string }) => m.id === 'PM-001');
  const keys = (m: { sensors: { key: string }[] }) => m.sensors.map((s) => s.key).sort().join(',');
  assert.notEqual(keys(motor), keys(pump));
});

test('every running machine has positive rpm and stopped machines have zero', async () => {
  const res = await request(app).get('/api/machines/states');
  for (const s of res.body) {
    if (s.state === 'running') assert.ok(s.rpm > 0, `${s.id} running with rpm ${s.rpm}`);
    else assert.equal(s.rpm, 0, `${s.id} ${s.state} with rpm ${s.rpm}`);
  }
});

test('no machine is labelled LIVE before a real sensor is connected', async () => {
  const res = await request(app).get('/api/machines/states');
  for (const s of res.body) assert.notEqual(s.dataMode, 'LIVE');
});

test('unknown machine returns 404', async () => {
  const res = await request(app).get('/api/machines/XX-999');
  assert.equal(res.status, 404);
});

test('wrong password is rejected', async () => {
  const res = await request(app).post('/api/auth/login').send({ email: 'admin@demo.local', password: 'nope' });
  assert.equal(res.status, 401);
});

test('admin endpoint: visitor 401, operator 403, admin 200', async () => {
  assert.equal((await request(app).get('/api/admin/users')).status, 401);
  const op = await login('operator@demo.local');
  assert.equal((await request(app).get('/api/admin/users').set('Authorization', `Bearer ${op}`)).status, 403);
  const admin = await login('admin@demo.local');
  const res = await request(app).get('/api/admin/users').set('Authorization', `Bearer ${admin}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.every((u: Record<string, unknown>) => !('passwordHash' in u)), 'hashes never leave the server');
});

test('a forged token is treated as a visitor', async () => {
  const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer not.a.token');
  assert.equal(res.status, 401);
});
