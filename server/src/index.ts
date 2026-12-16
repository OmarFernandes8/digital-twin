import { createServer } from 'node:http';
import { createApp } from './app';
import { config } from './config';
import { seedUsers, staffLoginEnabled } from './auth/users';
import { scenarioDirector, simulator } from './simulation/engine';
import { recoverInterrupted } from './controls/service';
import { persistStates, restoreStates } from './machines/persist';
import { getSettings, onSettingsChange } from './settings';
import { attachRealtime } from './realtime';
import { liveAnalysis } from './analysis/live';
import { openDb } from './db';
import { seedDatasets } from './datasets/seed';
import { ensureAnalyzed } from './datasets/analysis';
import { alertEngine } from './alerts/engine';
import { aiStatus } from './ai';
import { loadLimitOverrides } from './limits';

openDb();
seedUsers();
recoverInterrupted();
loadLimitOverrides();
const restored = restoreStates();
persistStates();
if (restored) console.log(`[state] restored the simulated state of ${restored} machines`);
// The administrator's setting decides whether the automatic fault cycle runs.
scenarioDirector.autoEnabled = getSettings().autoFaults;
onSettingsChange((s) => { scenarioDirector.autoEnabled = s.autoFaults; });
const seeded = seedDatasets();
ensureAnalyzed();
alertEngine.load();
console.log(`[data] datasets ready: ${seeded.join(', ') || 'none'}`);

// Analysis subscribes before the realtime stream so each broadcast carries fresh health.
simulator.onTick((readings) => {
  liveAnalysis.process(readings);
  alertEngine.process(readings, (id) => liveAnalysis.get(id));
});
const server = createServer(createApp());
attachRealtime(server, simulator);

// Ten minutes of backdated simulated history so charts are populated immediately.
simulator.warmUp(Math.round(600_000 / simulator.tickMs));
simulator.start();

server.listen(config.port, () => {
  console.log(`[api] listening on http://localhost:${config.port} (WebSocket /ws, tick ${simulator.tickMs} ms)`);
  const ai = aiStatus();
  console.log(`[api] AI assistant: ${ai.mode === 'llm' ? `language model ${ai.model}` : 'rule-based (no language model configured)'}`);
  console.log(`[api] staff login ${staffLoginEnabled() ? 'enabled' : 'disabled (set DEMO_STAFF_PASSWORD, or ADMIN_EMAIL and ADMIN_PASSWORD)'}`);
});

const shutdown = () => {
  simulator.stop();
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
