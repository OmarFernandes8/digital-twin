import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config';
import { authenticate } from './auth/middleware';
import { siteRouter } from './routes/site';
import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { readingsRouter } from './routes/readings';
import { datasetsRouter } from './routes/datasets';
import { maintenanceRouter } from './routes/maintenance';
import { aiRouter } from './routes/ai';
import { controlsRouter } from './routes/controls';
import { scenariosRouter } from './routes/scenarios';
import { limitsRouter } from './routes/limits';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.isProduction ? config.corsOrigins : true }));
  // Imports carry the CSV in the body and use their own larger limit.
  app.use((req, res, next) => (req.path.startsWith('/api/imports') ? next() : express.json({ limit: '1mb' })(req, res, next)));
  app.use(authenticate);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });
  app.use('/api', readingsRouter, datasetsRouter, maintenanceRouter, aiRouter, controlsRouter, scenariosRouter, limitsRouter, siteRouter, authRouter, adminRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Optional: serve the built web client from the same service.
  if (config.webDist) {
    const dist = path.resolve(config.webDist);
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[api] unhandled error', err);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}
