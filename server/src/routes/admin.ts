import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../auth/middleware';
import { createUser, getStaffUser, listStaff, setPassword, updateUser, UserError, PASSWORD_MIN, isLockedDemoAccount, DEMO_LOCKED } from '../auth/users';
import { audit, listAudit, staffActivity } from '../audit';
import { getSettings, updateSettings } from '../settings';

export const adminRouter = Router();

const bad = (res: Response, err: z.ZodError) =>
  res.status(400).json({ error: 'The request is not valid.', details: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`) });
function fail(res: Response, e: unknown) {
  if (e instanceof UserError) return res.status(e.status).json({ error: e.message });
  throw e;
}

const StaffRole = z.enum(['operator', 'engineer', 'supervisor', 'admin']);
const Access = z.array(z.string()).max(50).nullable();

adminRouter.get('/admin/users', requirePermission('users:manage'), (_req, res) => {
  res.json(listStaff());
});

const NewUser = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(200),
  role: StaffRole,
  password: z.string().min(PASSWORD_MIN).max(200),
  machineAccess: Access.default(null),
});
adminRouter.post('/admin/users', requirePermission('users:manage'), (req, res) => {
  const p = NewUser.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  try {
    const u = createUser(p.data, req.user!.id);
    audit(req.user, 'user.create', { type: 'user', id: u.id }, `Created ${u.role} account for ${u.name} (${u.email})`, { role: u.role, machineAccess: u.machineAccess });
    res.status(201).json(u);
  } catch (e) {
    fail(res, e);
  }
});

const UserPatch = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: StaffRole.optional(),
  active: z.boolean().optional(),
  machineAccess: Access.optional(),
});
adminRouter.patch('/admin/users/:id', requirePermission('users:manage'), (req, res) => {
  const p = UserPatch.safeParse(req.body);
  if (isLockedDemoAccount(String(req.params.id))) return res.status(403).json({ error: DEMO_LOCKED });
  if (!p.success) return bad(res, p.error);
  try {
    const { before, after } = updateUser(String(req.params.id), p.data, req.user!.id);
    const changes: string[] = [];
    if (before.role !== after.role) changes.push(`role ${before.role} → ${after.role}`);
    if (before.active !== after.active) changes.push(after.active ? 'reactivated' : 'deactivated');
    if (JSON.stringify(before.machineAccess) !== JSON.stringify(after.machineAccess)) changes.push(`machine access ${after.machineAccess ? after.machineAccess.join(', ') || 'none' : 'all machines'}`);
    if (before.name !== after.name) changes.push(`name → ${after.name}`);
    if (changes.length) {
      audit(req.user, 'user.update', { type: 'user', id: after.id }, `Updated ${after.name}: ${changes.join('; ')}`,
        { before: { role: before.role, active: before.active, machineAccess: before.machineAccess }, after: { role: after.role, active: after.active, machineAccess: after.machineAccess } });
    }
    res.json(after);
  } catch (e) {
    fail(res, e);
  }
});

const Reset = z.object({ password: z.string().min(PASSWORD_MIN).max(200) });
adminRouter.post('/admin/users/:id/password', requirePermission('users:manage'), (req, res) => {
  const p = Reset.safeParse(req.body);
  if (isLockedDemoAccount(String(req.params.id))) return res.status(403).json({ error: DEMO_LOCKED });
  if (!p.success) return bad(res, p.error);
  try {
    const id = String(req.params.id);
    setPassword(id, p.data.password);
    const u = getStaffUser(id)!;
    audit(req.user, 'user.password-reset', { type: 'user', id }, `Reset the password of ${u.name}`);
    res.json({ ok: true });
  } catch (e) {
    fail(res, e);
  }
});

/* ------------------------------------------------------------------ audit */

const q = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
adminRouter.get('/audit', requirePermission('audit:view'), (req, res) => {
  res.json(listAudit({
    actorId: q(req.query.actorId), action: q(req.query.action), entityType: q(req.query.entityType), entityId: q(req.query.entityId),
    machineId: q(req.query.machineId), from: q(req.query.from), to: q(req.query.to), q: q(req.query.q),
    limit: Number(req.query.limit) || 100, before: Number(req.query.before) || undefined,
  }));
});

adminRouter.get('/staff/activity', requirePermission('staff:view-activity'), (_req, res) => {
  res.json(staffActivity());
});

/* --------------------------------------------------------------- settings */

adminRouter.get('/settings', requirePermission('settings:manage'), (_req, res) => {
  res.json(getSettings());
});

const SettingsPatch = z.object({ autoFaults: z.boolean().optional(), aiMode: z.enum(['auto', 'rules']).optional() }).strict();
adminRouter.patch('/settings', requirePermission('settings:manage'), (req, res) => {
  const p = SettingsPatch.safeParse(req.body);
  if (!p.success) return bad(res, p.error);
  const before = getSettings();
  const after = updateSettings(p.data, req.user!.id);
  const changes = (Object.keys(p.data) as Array<keyof typeof after>).filter((k) => before[k] !== after[k]).map((k) => `${k}: ${before[k]} → ${after[k]}`);
  if (changes.length) audit(req.user, 'settings.update', { type: 'settings' }, `Changed settings: ${changes.join('; ')}`, { before, after });
  res.json(after);
});
