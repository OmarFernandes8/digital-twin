import { Router } from 'express';
import type { ScenarioStatus } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { scenarioDirector } from '../simulation/engine';
import { getState } from '../machines/stateStore';
import { getSettings } from '../settings';
import { audit } from '../audit';

export const scenariosRouter = Router();

/** The scenario currently on the site, whether manual or from the automatic cycle. */
export function scenarioStatus(now = Date.now()): ScenarioStatus {
  const active = scenarioDirector.at(now);
  const manual = scenarioDirector.manualInfo(now);
  return {
    scenarios: scenarioDirector.scenarios.map((s) => ({ id: s.id, machineId: s.machineId, title: s.title, description: s.description ?? '' })),
    active: active
      ? { id: active.scenario.id, machineId: active.scenario.machineId, title: active.scenario.title, phase: active.phase, manual: !!active.manual, startedBy: manual?.startedBy ?? null }
      : null,
    autoFaults: getSettings().autoFaults,
  };
}

scenariosRouter.get('/scenarios', requirePermission('scenarios:run'), (_req, res) => {
  res.json(scenarioStatus());
});

scenariosRouter.post('/scenarios/:id/start', requirePermission('scenarios:run'), (req, res) => {
  const s = scenarioDirector.scenarios.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ error: 'Unknown scenario' });
  if (getState(s.machineId)?.state !== 'running') {
    return res.status(409).json({ error: `${s.machineId} is not running in the simulation, so the condition would not show. Start the machine first.` });
  }
  scenarioDirector.run(s.id, req.user!.name);
  audit(req.user, 'scenario.start', { type: 'scenario', id: s.id }, `Started demonstration scenario "${s.title}" on ${s.machineId}`, { machineId: s.machineId });
  res.json(scenarioStatus());
});

scenariosRouter.post('/scenarios/stop', requirePermission('scenarios:run'), (req, res) => {
  const info = scenarioDirector.manualInfo();
  if (!info || !scenarioDirector.stop()) return res.status(409).json({ error: 'No scenario started from the selector is running' });
  audit(req.user, 'scenario.stop', { type: 'scenario', id: info.scenario.id }, `Stopped demonstration scenario "${info.scenario.title}"; ${info.scenario.machineId} is recovering`,
    { machineId: info.scenario.machineId });
  res.json(scenarioStatus());
});
