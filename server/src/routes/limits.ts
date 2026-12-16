import { Router } from 'express';
import { z } from 'zod';
import { defaultLimits, getMachine, normalizeLimits, validateLimits, type SensorThresholds } from '@dt/shared';
import { requirePermission } from '../auth/middleware';
import { audit, listAudit } from '../audit';
import { clearLimitOverride, listLimitOverrides, setLimitOverride } from '../limits';

export const limitsRouter = Router();

/** Expert limits in force. Public: everyone sees which limits the checks use. */
limitsRouter.get('/limits', (_req, res) => {
  res.json(listLimitOverrides());
});

/** Recent limit changes, newest first. */
limitsRouter.get('/limits/history', requirePermission('limits:manage'), (req, res) => {
  const machineId = typeof req.query.machineId === 'string' ? req.query.machineId : undefined;
  res.json(listAudit({ action: 'limits.', machineId, limit: 100 }));
});

const num = z.number().finite().optional();
const Body = z.object({
  direction: z.enum(['high', 'low', 'both']),
  warnHigh: num, critHigh: num, warnLow: num, critLow: num,
  reason: z.string().trim().min(5, 'Give a reason of at least 5 characters').max(500),
});

const fmt = (t: SensorThresholds | undefined) => {
  if (!t) return 'none';
  const parts: string[] = [];
  if (t.warnLow !== undefined) parts.push(`warn < ${t.warnLow}`);
  if (t.critLow !== undefined) parts.push(`crit < ${t.critLow}`);
  if (t.warnHigh !== undefined) parts.push(`warn > ${t.warnHigh}`);
  if (t.critHigh !== undefined) parts.push(`crit > ${t.critHigh}`);
  return parts.join(', ') || 'none';
};

function findSensor(machineId: string, sensorKey: string) {
  const m = getMachine(machineId);
  const s = m?.sensors.find((x) => x.key === sensorKey);
  return m && s ? { m, s } : null;
}

limitsRouter.put('/limits/:machineId/:sensorKey', requirePermission('limits:manage'), (req, res) => {
  const found = findSensor(String(req.params.machineId), String(req.params.sensorKey));
  if (!found) return res.status(404).json({ error: 'Unknown machine or sensor.' });
  const p = Body.safeParse(req.body);
  if (!p.success) return res.status(400).json({ error: p.error.issues[0]?.message ?? 'The request is not valid.' });
  const { reason, ...raw } = p.data;
  const next = normalizeLimits(raw);
  const problem = validateLimits(next);
  if (problem) return res.status(400).json({ error: problem });
  const { m, s } = found;
  const before = s.thresholds ? { ...s.thresholds } : undefined;
  const o = setLimitOverride(req.user!, m.id, s.key, next, reason);
  audit(req.user, 'limits.update', { type: 'machine', id: m.id },
    `${m.id} ${s.label}: limits ${fmt(before)} → ${fmt(next)}${s.unit ? ` (${s.unit})` : ''}. Reason: ${reason}`,
    { machineId: m.id, sensorKey: s.key, before, after: next, reason });
  res.json(o);
});

limitsRouter.delete('/limits/:machineId/:sensorKey', requirePermission('limits:manage'), (req, res) => {
  const found = findSensor(String(req.params.machineId), String(req.params.sensorKey));
  if (!found) return res.status(404).json({ error: 'Unknown machine or sensor.' });
  const { m, s } = found;
  const before = s.thresholds ? { ...s.thresholds } : undefined;
  if (!clearLimitOverride(m.id, s.key)) return res.status(404).json({ error: 'This sensor already uses the default limits.' });
  const after = defaultLimits(m.id, s.key);
  audit(req.user, 'limits.reset', { type: 'machine', id: m.id },
    `${m.id} ${s.label}: limits reset to the defaults (${fmt(after)})`, { machineId: m.id, sensorKey: s.key, before, after });
  res.status(204).end();
});
