import { Router } from 'express';
import { MACHINES, SITE_AREAS, SITE_NAME, getMachine } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { getState, getStates } from '../machines/stateStore';

export const siteRouter = Router();

// Public demonstration data: machine configuration and operating state only.
siteRouter.get('/site', requirePermission('site:view'), (_req, res) => {
  res.json({ name: SITE_NAME, areas: SITE_AREAS, machines: MACHINES, states: getStates() });
});

siteRouter.get('/machines/states', requirePermission('site:view'), (_req, res) => {
  res.json(getStates());
});

siteRouter.get('/machines/:id', requirePermission('site:view'), (req, res) => {
  const machine = getMachine(String(req.params.id));
  if (!machine) {
    res.status(404).json({ error: 'Machine not found' });
    return;
  }
  res.json({ machine, state: getState(machine.id) });
});
