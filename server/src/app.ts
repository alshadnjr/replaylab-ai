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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(config: ReplaylabConfig, customStore?: ReplaylabStore): {
  app: Express;
  store: ReplaylabStore;
} {
  const store = customStore ?? new ReplaylabStore(config.dbPath);
  if (config.demoSeed && store.listRuns().length === 0) {
    seedDemoData(store, { testsDir: config.testsDir, exportSampleTest: false });
  }

  const app = express();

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
  app.use(express.json({ limit: '10mb' }));

  app.use('/v1', createProxyRouter(store, config));
  app.use('/api', createApiRouter(store, config));

  // Serve built web UI in production mode (`npm start`)
  const webDist = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDist)) {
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
