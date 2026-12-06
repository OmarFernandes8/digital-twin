import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { can, type Permission, type PublicUser } from '@dt/shared';
import { config } from '../config';
import { userForToken } from './users';

declare module 'express-serve-static-core' {
  interface Request {
    user?: PublicUser;
  }
}

const TOKEN_TTL = '8h';

/** `tv` is the account's token version: changing role, deactivating or resetting a password revokes old tokens. */
export function issueToken(user: PublicUser, tokenVersion = 0): string {
  return jwt.sign({ sub: user.id, role: user.role, tv: tokenVersion }, config.jwtSecret, { expiresIn: TOKEN_TTL });
}

/**
 * Attaches req.user when a valid bearer token is present. The user is reloaded from the database on
 * every request, so role and access changes apply at once. Never rejects.
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      const payload = jwt.verify(header.slice(7), config.jwtSecret) as { sub: string; tv?: number };
      const user = userForToken(payload.sub, payload.tv);
      if (user) req.user = user;
    } catch {
      // Invalid or expired token: treat as a public visitor.
    }
  }
  next();
}

/** Rejects the request unless the caller's role holds the permission. */
export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user && permission !== 'site:view') {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!can(req.user?.role, permission)) {
      res.status(403).json({ error: `Your role does not have the "${permission}" permission` });
      return;
    }
    next();
  };
}
