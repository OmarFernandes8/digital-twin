import { Router } from 'express';
import { z } from 'zod';
import { issueToken } from '../auth/middleware';
import { checkPassword, PASSWORD_MIN, setPassword, staffLoginEnabled, tokenVersion, verifyCredentials } from '../auth/users';
import { audit } from '../audit';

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
  const result = await verifyCredentials(parsed.data.email, parsed.data.password);
  if (!result.ok) {
    if (result.reason === 'locked') {
      res.status(429).json({ error: 'Too many failed sign-in attempts. Try again in 15 minutes.' });
      return;
    }
    audit('system', 'auth.login-failed', { type: 'auth' }, `Failed sign-in attempt for ${parsed.data.email.trim().toLowerCase()}`);
    // The same message for unknown, wrong-password and deactivated accounts.
    res.status(401).json({ error: 'Incorrect email or password' });
    return;
  }
  audit(result.user, 'auth.login', { type: 'user', id: result.user.id }, `${result.user.name} signed in`);
  res.json({ token: issueToken(result.user, result.tokenVersion), user: result.user });
});

authRouter.get('/auth/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  res.json({ user: req.user });
});

const PasswordChange = z.object({ current: z.string().min(1).max(200), next: z.string().min(PASSWORD_MIN).max(200) });
authRouter.post('/auth/password', async (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  const p = PasswordChange.safeParse(req.body);
  if (!p.success) {
    res.status(400).json({ error: `The new password needs at least ${PASSWORD_MIN} characters` });
    return;
  }
  if (!(await checkPassword(req.user.id, p.data.current))) {
    res.status(403).json({ error: 'The current password is not correct' });
    return;
  }
  setPassword(req.user.id, p.data.next);
  audit(req.user, 'user.password-change', { type: 'user', id: req.user.id }, `${req.user.name} changed their password`);
  // Other sessions are signed out; this one receives a fresh token.
  res.json({ token: issueToken(req.user, tokenVersion(req.user.id)) });
});
