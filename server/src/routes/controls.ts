import { Router, type Response } from 'express';
import { z } from 'zod';
import { can, getMachine, type ControlStatus } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import {
  approveRequest, cancelRequest, ControlError, createRequest, directAction, getRequest, listRequests, pendingCount, rejectRequest,
} from '../controls/service';

export const controlsRouter = Router();

function fail(res: Response, e: unknown) {
  if (e instanceof ControlError) return res.status(e.status).json({ error: e.message });
  throw e;
}
const bad = (res: Response, err: z.ZodError) =>
  res.status(400).json({ error: 'The request is not valid.', details: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`) });

const STATUSES = ['pending', 'approved', 'rejected', 'completed', 'cancelled', 'failed', 'open'];
const canSeeControls = (role: Parameters<typeof can>[0]) => can(role, 'control:request') || can(role, 'control:approve');

/** Pending count for the notification bell: approvers see all, requesters their own. */
controlsRouter.get('/controls/summary', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (!canSeeControls(req.user.role)) return res.status(403).json({ error: 'Your role cannot view control requests' });
  const mine = listRequests({ requestedBy: req.user.id, status: 'pending' }).length;
  res.json({ pending: can(req.user.role, 'control:approve') ? pendingCount() : mine, mine });
});

/** Approvers see every request; requesters see their own. */
controlsRouter.get('/controls', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (!canSeeControls(req.user.role)) return res.status(403).json({ error: 'Your role cannot view control requests' });
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status' });
  const machineId = typeof req.query.machineId === 'string' ? req.query.machineId : undefined;
  res.json(listRequests({
    status: status as ControlStatus | 'open' | undefined,
    machineId,
    requestedBy: can(req.user.role, 'control:approve') ? undefined : req.user.id,
    limit: Number(req.query.limit) || 100,
  }));
});

const NewRequest = z.object({
  machineId: z.string().min(1),
  action: z.enum(['start', 'stop', 'pause', 'restart']),
  reason: z.string().trim().min(3, 'Give a short reason').max(1000),
});
controlsRouter.post('/controls', requirePermission('control:request'), (req, res) => {
  const p = NewRequest.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  if (!getMachine(p.data.machineId)) return res.status(404).json({ error: 'Unknown machine' });
  try {
    res.status(201).json(createRequest(req.user!, p.data));
  } catch (e) {
    fail(res, e);
  }
});

/** Supervisors and administrators: apply a simulated action at once (no second approval). */
const Direct = NewRequest.extend({ reason: z.string().trim().max(1000).optional() });
controlsRouter.post('/controls/direct', requirePermission('control:approve'), (req, res) => {
  const p = Direct.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  if (!getMachine(p.data.machineId)) return res.status(404).json({ error: 'Unknown machine' });
  try {
    res.status(201).json(directAction(req.user!, { ...p.data, reason: p.data.reason || 'Direct action from the site view' }));
  } catch (e) {
    fail(res, e);
  }
});

const Decision = z.object({ comment: z.string().trim().max(1000).optional() });
controlsRouter.post('/controls/:id/approve', requirePermission('control:approve'), (req, res) => {
  const p = Decision.safeParse(req.body ?? {});
  if (!p.success) return bad(res, p.error);
  try {
    res.json(approveRequest(req.user!, String(req.params.id), p.data.comment || null));
  } catch (e) {
    fail(res, e);
  }
});

const Rejection = z.object({ comment: z.string().trim().min(3, 'Give the reason for rejecting').max(1000) });
controlsRouter.post('/controls/:id/reject', requirePermission('control:approve'), (req, res) => {
  const p = Rejection.safeParse(req.body ?? {});
  if (!p.success) return bad(res, p.error);
  try {
    res.json(rejectRequest(req.user!, String(req.params.id), p.data.comment));
  } catch (e) {
    fail(res, e);
  }
});

controlsRouter.post('/controls/:id/cancel', requirePermission('control:request'), (req, res) => {
  try {
    res.json(cancelRequest(req.user!, String(req.params.id), can(req.user!.role, 'control:approve')));
  } catch (e) {
    fail(res, e);
  }
});

controlsRouter.get('/controls/:id', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  const r = getRequest(String(req.params.id));
  if (!r || !canSeeControls(req.user.role) || (!can(req.user.role, 'control:approve') && r.requestedById !== req.user.id)) {
    return res.status(404).json({ error: 'Request not found' });
  }
  res.json(r);
});
