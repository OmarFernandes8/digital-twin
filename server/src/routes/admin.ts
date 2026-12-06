import { Router } from 'express';
import { requirePermission } from '../auth/middleware';
import { listUsers } from '../auth/users';

export const adminRouter = Router();

adminRouter.get('/admin/users', requirePermission('users:manage'), (_req, res) => {
  res.json(listUsers());
});
