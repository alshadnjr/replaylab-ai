import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import type { Express, NextFunction, Request, Response } from 'express';
import type { ReplaylabConfig } from './config.js';
import { ReplaylabStore } from './db.js';
import { createProxyRouter } from './proxy.js';
import { createApiRouter } from './api.js';
import { seedDemoData } from './demo.js';
import { createPublicDemoHandler, PROXY_DISABLED_MESSAGE } from './public-demo.js';
import { createAccessControl, crossSiteGuard, hostGuard, securityHeaders } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(config: ReplaylabConfig, customStore?: ReplaylabStore): {
  app: Express;
  store: ReplaylabStore;
} {
  const store =
    customStore ?? new ReplaylabStore(config.publicDemo ? ':memory:' : config.dbPath);
  if (!config.publicDemo && config.demoSeed && store.listRuns().length === 0) {
    seedDemoData(store, { testsDir: config.testsDir, exportSampleTest: false });
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);

  const allowedOrigins = [
    'http://127.0.0.1:4101',
    'http://localhost:4101',
    `http://${config.host}:${config.port}`,
    `http://localhost:${config.port}`,
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
      : []),
  ];

  app.use(
    cors({
      origin: allowedOrigins,
    })
  );
  if (!config.publicDemo) app.use(hostGuard(config));
  app.use(crossSiteGuard(allowedOrigins));

  if (config.publicDemo) {
    // Answer before parsing a body, so prompts sent here by mistake are never read.
    app.use('/v1', (_req: Request, res: Response) => {
      res.status(403).json({
        error: { message: PROXY_DISABLED_MESSAGE, type: 'replaylab_public_demo' },
      });
    });
    app.use(express.json({ limit: '2mb' }));
    app.use('/api', createPublicDemoHandler(config, createApiRouter));
  } else {
    const access = createAccessControl(config);
    app.use('/api/session', express.json({ limit: '4kb' }), access.sessionRouter);
    app.use(['/v1', '/api'], access.guard);
    app.use(express.json({ limit: '10mb' }));
    app.use('/v1', createProxyRouter(store, config));
    app.use('/api', createApiRouter(store, config));
  }

  // Serve built web UI in production mode (`npm start`)
  // (`server/dist` in the repository, `dist` in the published package).
  const webDist = ['../../web/dist', '../web/dist']
    .map((dir) => path.resolve(__dirname, dir))
    .find((dir) => fs.existsSync(path.join(dir, 'index.html')));
  if (webDist) {
    app.use(express.static(webDist));
    app.get(/^(?!\/(?:v1|api)\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const errObj = err as { status?: number; statusCode?: number } | null;
    const rawStatus = errObj?.status ?? errObj?.statusCode;
    const status =
      typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(status).json({ error: message });
  });

  return { app, store };
}
