import { Router } from 'express';
import { getMachine } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { simulator } from '../simulation/engine';

export const readingsRouter = Router();

const limitOf = (q: unknown, max: number, fallback: number) => {
  const n = Number(q);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : fallback;
};

/** Recent readings for every machine (used to fill charts on first load). */
readingsRouter.get('/readings/recent', requirePermission('site:view'), (req, res) => {
  const limit = limitOf(req.query.limit, 450, 150);
  const out: Record<string, unknown> = {};
  for (const r of simulator.allLatest()) out[r.machineId] = simulator.recent(r.machineId, limit);
  res.json({ tickMs: simulator.tickMs, readings: out });
});

readingsRouter.get('/machines/:id/readings', requirePermission('site:view'), (req, res) => {
  const machine = getMachine(String(req.params.id));
  if (!machine) {
    res.status(404).json({ error: 'Machine not found' });
    return;
  }
  res.json({ machineId: machine.id, tickMs: simulator.tickMs, readings: simulator.recent(machine.id, limitOf(req.query.limit, 450, 450)) });
});
