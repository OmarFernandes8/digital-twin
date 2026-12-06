import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MACHINES, AMBIENT_TEMPERATURE, getMachine, summarizeThresholds, evaluateSensor } from '@dt/shared';
import { Simulator } from '../src/simulation/engine';
import { getState, resetStates, setOperatingState } from '../src/machines/stateStore';

beforeEach(() => resetStates());

function corr(a: number[], b: number[]): number {
  const ma = a.reduce((s, v) => s + v, 0) / a.length;
  const mb = b.reduce((s, v) => s + v, 0) / b.length;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}

test('each reading contains exactly that machine’s own sensors', () => {
  const sim = new Simulator({ seed: 1 });
  for (const r of sim.step()) {
    const m = getMachine(r.machineId)!;
    assert.deepEqual(Object.keys(r.values).sort(), m.sensors.map((s) => s.key).sort());
    assert.equal(r.mode, 'SIMULATION');
  }
});

test('running machines raise no threshold warnings during normal simulation', () => {
  const sim = new Simulator({ seed: 2 });
  for (let i = 0; i < 1500; i++) {
    for (const r of sim.step()) {
      if (getState(r.machineId)?.state !== 'running') continue;
      const summary = summarizeThresholds(getMachine(r.machineId)!, r);
      assert.equal(summary.breaches.length, 0, `${r.machineId} step ${i}: ${JSON.stringify(summary.breaches)}`);
    }
  }
});

test('stopping a machine coasts it down, cools it and nulls statistics; restarting recovers', () => {
  const sim = new Simulator({ seed: 3 });
  for (let i = 0; i < 20; i++) sim.step(2);
  setOperatingState('WT-001', 'stopped');
  setOperatingState('MT-001', 'stopped');
  for (let i = 0; i < 10; i++) sim.step(2);
  const wt = sim.latest('WT-001')!.values;
  const mt = sim.latest('MT-001')!.values;
  assert.equal(wt.rpm, 0, 'turbine speed decays to zero');
  assert.equal(wt.power_output, 0);
  assert.equal(wt.kurtosis, null, 'kurtosis is not meaningful at standstill');
  assert.ok((wt.wind_speed ?? 0) > 0, 'wind keeps blowing');
  assert.equal(mt.rpm, 0);
  assert.equal(mt.current, 0);
  assert.ok((mt.voltage ?? 0) > 380, 'supply voltage still present at the terminals');
  assert.ok((mt.temperature ?? 0) < 72 && (mt.temperature ?? 0) > AMBIENT_TEMPERATURE, 'winding cools gradually');
  assert.equal(getState('WT-001')!.rpm, 0, 'animation speed follows the state');

  setOperatingState('MT-001', 'running');
  for (let i = 0; i < 10; i++) sim.step(2);
  assert.ok((sim.latest('MT-001')!.values.rpm ?? 0) > 1400, 'motor back up to speed');
});

test('turbine vibration RMS rises with RPM, as fitted from the dataset', () => {
  const sim = new Simulator({ seed: 4 });
  const rpm: number[] = [];
  const rms: number[] = [];
  for (let i = 0; i < 2000; i++) {
    const r = sim.step(2).find((x) => x.machineId === 'WT-002')!;
    rpm.push(r.values.rpm!);
    rms.push(r.values.vibration_rms!);
  }
  assert.ok(corr(rpm, rms) > 0.6, `correlation ${corr(rpm, rms).toFixed(2)}`);
  assert.ok(Math.min(...rpm) >= 700 && Math.max(...rpm) <= 1220, 'speed stays in the observed 700–1220 rpm range');
});

test('a stopped machine does not raise low-limit alarms', () => {
  const sim = new Simulator({ seed: 7 });
  setOperatingState('PM-001', 'stopped');
  for (let i = 0; i < 15; i++) sim.step(2);
  const r = sim.latest('PM-001')!;
  assert.equal(r.state, 'stopped');
  assert.equal(r.values.flow_rate, 0);
  assert.equal(summarizeThresholds(getMachine('PM-001')!, r).breaches.length, 0);
  // The same zero flow while running is critical.
  assert.equal(evaluateSensor(getMachine('PM-001')!.sensors[0], 0, 'running'), 'critical');
});

test('an offline machine reports no values', () => {
  const sim = new Simulator({ seed: 5 });
  setOperatingState('GN-001', 'offline');
  const r = sim.step().find((x) => x.machineId === 'GN-001')!;
  assert.ok(Object.values(r.values).every((v) => v === null));
});

test('threshold evaluation: warning and critical limits', () => {
  const m = getMachine('MT-001')!;
  const temp = m.sensors.find((s) => s.key === 'temperature')!;
  assert.equal(evaluateSensor(temp, 90), 'normal');
  assert.equal(evaluateSensor(temp, 115), 'warning');
  assert.equal(evaluateSensor(temp, 135), 'critical');
  assert.equal(evaluateSensor(temp, null), 'unknown');
  const volt = m.sensors.find((s) => s.key === 'voltage')!;
  assert.equal(evaluateSensor(volt, 375), 'warning');
  assert.equal(evaluateSensor(volt, 350), 'critical');
});

test('history is capped and the catalogue has 13 machines including the bearing rig', () => {
  const sim = new Simulator({ seed: 6, historySize: 50 });
  for (let i = 0; i < 80; i++) sim.step();
  assert.equal(sim.recent('PM-001').length, 50);
  assert.equal(MACHINES.length, 13);
  assert.ok(getMachine('BR-001'));
});
