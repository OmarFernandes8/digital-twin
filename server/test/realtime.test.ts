import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import request from 'supertest';
import type { ServerMessage } from '@dt/shared';
import { createApp } from '../src/app';
import { attachRealtime } from '../src/realtime';
import { simulator } from '../src/simulation/engine';

test('WebSocket sends a hello snapshot, then ticks with readings for every machine', async () => {
  simulator.warmUp(5);
  const server = createServer(createApp());
  const wss = attachRealtime(server, simulator);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as AddressInfo).port;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const messages: ServerMessage[] = [];
  await new Promise<void>((resolve, reject) => {
    ws.on('message', (d) => {
      messages.push(JSON.parse(String(d)));
      if (messages.length === 1) simulator.step();
      if (messages.length === 2) resolve();
    });
    ws.on('error', reject);
  });
  const [hello, tick] = messages;
  assert.equal(hello.type, 'hello');
  if (hello.type === 'hello') assert.equal(hello.latest.length, 13);
  assert.equal(tick.type, 'tick');
  if (tick.type === 'tick') assert.equal(tick.readings.length, 13);
  ws.close();
  wss.close();
  server.close();
});

test('readings endpoints return history and 404 for unknown machines', async () => {
  simulator.warmUp(10);
  const app = createApp();
  const one = await request(app).get('/api/machines/PM-001/readings?limit=5');
  assert.equal(one.status, 200);
  assert.equal(one.body.readings.length, 5);
  assert.ok('flow_rate' in one.body.readings[0].values);
  const all = await request(app).get('/api/readings/recent?limit=3');
  assert.equal(Object.keys(all.body.readings).length, 13);
  assert.equal((await request(app).get('/api/machines/NOPE/readings')).status, 404);
});
