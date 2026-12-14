import type { Request, Response, Router } from 'express';
import express from 'express';
import type { RewindConfig } from './config.js';
import type { RewindStore } from './db.js';

export function createApiRouter(store: RewindStore, config: RewindConfig): Router {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      host: config.host,
      port: config.port,
      upstreamConfigured: Boolean(config.upstreamApiKey),
      upstreamBaseUrl: config.upstreamBaseUrl,
    });
  });

  router.get('/runs', (req: Request, res: Response) => {
    const runs = store.listRuns({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      source: typeof req.query.source === 'string' ? req.query.source : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    res.json({ runs });
  });

  router.get('/runs/:id', (req: Request, res: Response) => {
    const detail = store.getRunDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }
    res.json(detail);
  });

  router.delete('/runs/:id', (req: Request, res: Response) => {
    const deleted = store.deleteRun(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }
    res.json({ deleted: true });
  });

  return router;
}
