import { Router } from 'express';
import { z } from 'zod';
import { issueToken } from '../auth/middleware';
import { staffLoginEnabled, verifyCredentials } from '../auth/users';

export const authRouter = Router();

const LoginBody = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });

authRouter.get('/auth/config', (_req, res) => {
  res.json({ staffLoginEnabled: staffLoginEnabled() });
});

authRouter.post('/auth/login', async (req, res) => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid email and password' });
    return;
  }
  if (!staffLoginEnabled()) {
    res.status(503).json({ error: 'Staff login is not configured on this server' });
    return;
  }
  const user = await verifyCredentials(parsed.data.email, parsed.data.password);
  if (!user) {
    res.status(401).json({ error: 'Incorrect email or password' });
    return;
  }
  res.json({ token: issueToken(user), user });
});

authRouter.get('/auth/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  res.json({ user: req.user });
});
