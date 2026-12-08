import { randomBytes } from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  /** Comma-separated list of allowed browser origins (production). */
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
  /** A per-process random secret in development; must be set in production. */
  jwtSecret: process.env.JWT_SECRET ?? (isProduction ? '' : randomBytes(32).toString('hex')),
  /**
   * Password for the seeded demonstration staff accounts. In development a
   * known default is used; in production staff login is disabled unless set.
   */
  demoPassword: process.env.DEMO_STAFF_PASSWORD ?? (isProduction ? '' : 'demo1234'),
  /**
   * Show the shared demo logins (emails and password) on the sign-in page. Meant for a public
   * university demonstration where anyone may try the staff roles; everything stays simulated.
   */
  publicDemoLogins: (process.env.PUBLIC_DEMO_LOGINS ?? (isProduction ? 'false' : 'true')) === 'true',
  /** Directory of the built web client to serve (single-service deployment). */
  webDist: process.env.WEB_DIST ?? '',
};

if (isProduction && !config.jwtSecret) {
  throw new Error('JWT_SECRET must be set in production.');
}
