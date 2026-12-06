import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { catalogContext, computeHealth, convertUnit, getMachine, ReadingAnalyzer, healthStatus } from '@dt/shared';
import { openDb } from '../src/db';
import { seedDatasets } from '../src/datasets/seed';
import { ensureAnalyzed, getDatasetPayload } from '../src/datasets/analysis';
import { getRows, listDatasets } from '../src/datasets/repository';
import { parseCsv, detectDelimiter, toNumber } from '../src/datasets/csv';
import { importCsv, ImportError, previewCsv, type ImportRequest } from '../src/datasets/import';
import { createApp } from '../src/app';
import { seedUsers, verifyCredentials } from '../src/auth/users';
import { issueToken } from '../src/auth/middleware';
import { Simulator } from '../src/simulation/engine';
import { LiveAnalysis } from '../src/analysis/live';

const engineer = { id: 'u-eng', name: 'Test Engineer', email: 'eng@test', role: 'engineer' as const };

before(() => {
  openDb(':memory:');
  seedDatasets();
  ensureAnalyzed();
  seedUsers('test-pass');
});

test('CSV parser handles quotes, BOM, semicolons and decimal commas', () => {
  assert.deepEqual(parseCsv('﻿a,b\n"x, y","he said ""hi"""\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
  assert.equal(detectDelimiter('a;b;c\n1,5;2;3'), ';');
  assert.equal(toNumber('1,5'), 1.5);
  assert.equal(toNumber('NaN'), null);
  assert.equal(toNumber(''), null);
});

test('project datasets are seeded with the right row counts and machines', () => {
  const ds = Object.fromEntries(listDatasets().map((d) => [d.id, d]));
  assert.equal(ds['wt1-sweden'].rowCount, 2982);
  assert.equal(ds['wt1-sweden'].machineId, 'WT-001');
  assert.equal(ds['wt2-sweden'].rowCount, 3005);
  assert.equal(ds['wt2-sweden'].machineId, 'WT-002');
  assert.equal(ds['pronostia-b11'].rowCount, 1652);
  assert.equal(ds['pronostia-b11'].machineId, 'BR-001');
  assert.equal(listDatasets('WT-001').length, 1);
});

test('rule-based detectors flag few turbine readings and the PRONOSTIA degradation', () => {
  const wt1 = getDatasetPayload('wt1-sweden')!;
  assert.ok(wt1.stats.overallRate < 0.05, `WT-001 rate ${wt1.stats.overallRate}`);
  assert.equal(wt1.stats.relations.length, 1, 'RMS vs speed relation fitted');

  const br = getDatasetPayload('pronostia-b11')!;
  assert.ok(br.stats.recentRate > br.stats.overallRate, 'late run flagged more than average');
  const sourceFlagged = br.rows.filter((r) => r.labels?.source_status === 'Elevated Vibration');
  assert.equal(sourceFlagged.length, 14);
  for (const r of sourceFlagged) assert.ok(br.findings[r.i]?.length, `row ${r.i} flagged by the source file is also caught`);
  assert.equal(br.reports.length, 7);
  const last = br.health[br.health.length - 1];
  const first = br.health[0];
  assert.ok(first.score! >= 80 && last.score! < first.score!, 'health falls during the run-to-failure test');
});

test('health scores stay within 0–100 and statuses follow the bands', () => {
  for (const id of ['wt1-sweden', 'wt2-sweden', 'pronostia-b11']) {
    for (const h of getDatasetPayload(id)!.health) {
      if (h.score === null) continue;
      assert.ok(h.score >= 0 && h.score <= 100);
      assert.equal(h.status, healthStatus(h.score));
    }
  }
  assert.equal(healthStatus(80), 'normal');
  assert.equal(healthStatus(79), 'warning');
  assert.equal(healthStatus(59), 'critical');
  assert.equal(healthStatus(null), 'unavailable');
});

test('reading a dataset does not change it', () => {
  const before = JSON.stringify(getRows('wt2-sweden'));
  getDatasetPayload('wt2-sweden');
  getDatasetPayload('wt2-sweden');
  assert.equal(JSON.stringify(getRows('wt2-sweden')), before);
});

test('unit conversion', () => {
  assert.ok(Math.abs(convertUnit(1, 'in/s', 'mm/s') - 25.4) < 1e-9);
  assert.ok(Math.abs(convertUnit(212, '°F', '°C') - 100) < 1e-9);
  assert.ok(Math.abs(convertUnit(14.5038, 'psi', 'bar') - 1) < 1e-4);
});

const csv = [
  'time,temp_f,vib,flag',
  '2026-01-01 00:00:00,104,2.1,0',
  '2026-01-01 00:01:00,,2.2,0',
  '2026-01-01 00:02:00,110,2.3,1',
  '2026-01-01 00:02:00,999,9.9,0',
  'not a date,100,2.0,0',
  '2026-01-01 00:03:00,112,abc,0',
].join('\n');

function req(over: Partial<ImportRequest> = {}): ImportRequest {
  return {
    machineId: 'MT-001',
    name: 'Motor test import',
    sourceFile: 'motor.csv',
    csv,
    time: { column: 'time', basis: 'timestamp', elapsedUnit: 'seconds', intervalSeconds: null },
    mapping: [
      { sensorKey: 'temperature', column: 'temp_f', unit: '°F' },
      { sensorKey: 'vibration', column: 'vib', unit: 'mm/s' },
    ],
    missing: 'interpolate',
    modelFlagColumn: 'flag',
    ...over,
  };
}

test('preview describes the columns without storing anything', () => {
  const n = listDatasets().length;
  const p = previewCsv(csv);
  assert.equal(p.rowCount, 6);
  assert.equal(p.columns.find((c) => c.name === 'temp_f')!.missing, 1);
  assert.equal(listDatasets().length, n);
});

test('import validates, converts units, drops bad rows and interpolates', () => {
  const m = getMachine('MT-001')!;
  const keys = m.sensors.map((s) => s.key);
  assert.ok(keys.includes('temperature') && keys.includes('vibration'), `MT-001 sensors: ${keys}`);
  const r = importCsv(req(), engineer);
  assert.equal(r.rowsRead, 6);
  assert.equal(r.dropped.invalidTime, 1);
  assert.equal(r.dropped.duplicateTime, 1);
  assert.equal(r.rowsImported, 4);
  assert.equal(r.nonNumericCells, 1);
  assert.equal(r.filledByInterpolation, 1);
  assert.equal(r.leftEmpty, 1, 'last vibration value cannot be interpolated');
  const rows = getRows(r.datasetId);
  assert.ok(Math.abs(rows[0].values.temperature! - 40) < 1e-9, '104 °F → 40 °C');
  assert.ok(Math.abs(rows[1].values.temperature! - (40 + 43.333333333) / 2) < 1e-6);
  assert.equal(rows[2].labels?.model_flag, 1);
  assert.ok(getDatasetPayload(r.datasetId)!.health.length === 4);

  const skip = importCsv(req({ missing: 'skip_row' }), engineer);
  assert.equal(skip.rowsImported, 2);
  assert.equal(skip.dropped.missingValues, 2);
});

test('import rejects bad mappings', () => {
  assert.throws(() => importCsv(req({ mapping: [{ sensorKey: 'nope', column: 'vib', unit: 'mm/s' }] }), engineer), ImportError);
  assert.throws(() => importCsv(req({ mapping: [{ sensorKey: 'vibration', column: 'vib', unit: '°C' }] }), engineer), ImportError);
  assert.throws(() => importCsv(req({ mapping: [{ sensorKey: 'vibration', column: 'missing', unit: 'mm/s' }] }), engineer), ImportError);
  assert.throws(() => importCsv(req({ machineId: 'XX-999' }), engineer), ImportError);
});

test('dataset API is public to read; imports need the data:import permission', async () => {
  const app = createApp();
  const list = await request(app).get('/api/datasets').expect(200);
  assert.ok(list.body.length >= 3);
  const d = await request(app).get('/api/datasets/pronostia-b11').expect(200);
  assert.equal(d.body.rows.length, 1652);
  await request(app).get('/api/datasets/none').expect(404);

  await request(app).post('/api/imports/preview').send({ csv }).expect(401);
  const login = async (email: string) => {
    const r = await verifyCredentials(email, 'test-pass');
    assert.ok(r.ok);
    return r.user;
  };
  const operator = await login('operator@demo.local');
  const eng = await login('engineer@demo.local');
  await request(app).post('/api/imports/preview').set('Authorization', `Bearer ${issueToken(operator)}`).send({ csv }).expect(403);
  const tok = `Bearer ${issueToken(eng)}`;
  await request(app).post('/api/imports/preview').set('Authorization', tok).send({ csv }).expect(200);
  const bad = await request(app).post('/api/imports').set('Authorization', tok).send({ ...req(), mapping: [] }).expect(400);
  assert.ok(bad.body.details.length);
  const ok = await request(app).post('/api/imports').set('Authorization', tok).send(req()).expect(201);
  await request(app).delete('/api/datasets/wt1-sweden').set('Authorization', tok).expect(400);
  await request(app).delete(`/api/datasets/${ok.body.datasetId}`).set('Authorization', tok).expect(200);
  await request(app).get(`/api/datasets/${ok.body.datasetId}`).expect(404);
});

test('normal simulation produces a low live anomaly rate and healthy scores', () => {
  const sim = new Simulator({ seed: 42 });
  const live = new LiveAnalysis();
  sim.onTick((r) => live.process(r));
  sim.warmUp(150);
  for (const h of live.all()) {
    const m = getMachine(h.machineId)!;
    assert.ok(h.anomalyRate < 0.1, `${m.id} live rate ${h.anomalyRate}`);
    if (h.score !== null) assert.ok(h.score >= 60, `${m.id} score ${h.score}`);
  }
});

test('detectors and health respond to a clear fault', () => {
  const m = getMachine('MT-001')!;
  const ctx = catalogContext(m);
  const a = new ReadingAnalyzer(m, ctx);
  const values: Record<string, number> = {};
  for (const s of m.sensors) values[s.key] = s.nominal;
  assert.equal(a.analyze(values, 'running').length, 0);
  const vib = m.sensors.find((s) => s.key === 'vibration')!;
  const bad = { ...values, vibration: vib.normalMax * 6 };
  const f = a.analyze(bad, 'running');
  assert.ok(f.some((x) => x.detector === 'threshold' && x.severity === 'critical'));
  const good = computeHealth(m, values, 'running', 0, ctx);
  const worse = computeHealth(m, bad, 'running', 0.2, ctx);
  assert.ok(good.score! > worse.score!);
  assert.equal(computeHealth(m, {}, 'offline', 0, ctx).status, 'unavailable');
});
