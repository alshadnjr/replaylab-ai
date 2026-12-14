import type { Request, Response, Router } from 'express';
import express from 'express';
import { z } from 'zod';
import type { ReplayPayload } from '@rewind/shared';
import type { RewindConfig } from './config.js';
import type { RewindStore } from './db.js';
import { executeReplay, type ReplayError } from './replay.js';

const ReplayBodySchema = z.object({
  fromStepIndex: z.number().int().min(0),
  model: z.string().min(1).optional(),
  temperature: z.number().min(0).max(2).optional(),
  editedMessages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant', 'tool']),
        content: z.string().nullable(),
        name: z.string().optional(),
        tool_call_id: z.string().optional(),
        tool_calls: z.array(z.any()).optional(),
      })
    )
    .optional(),
  responseFormat: z.any().optional(),
  simulateDemoFix: z.boolean().optional(),
});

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

  router.post('/runs/:id/replay', async (req: Request, res: Response) => {
    const parsed = ReplayBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid replay payload' });
      return;
    }

    const upstreamKey = req.header('x-rewind-upstream-key');
    const upstreamUrlHeader = req.header('x-rewind-upstream-url');
    const upstreamBaseUrl =
      upstreamUrlHeader && /^https?:\/\//i.test(upstreamUrlHeader.trim())
        ? upstreamUrlHeader.trim()
        : undefined;

    try {
      const comparison = await executeReplay(
        store,
        config,
        String(req.params.id),
        parsed.data as ReplayPayload,
        {
          upstreamKey: upstreamKey || undefined,
          upstreamBaseUrl,
        }
      );
      res.json(comparison);
    } catch (err) {
      const status = (err as ReplayError).statusCode || 500;
      const message = err instanceof Error ? err.message : 'Replay failed';
      res.status(status).json({ error: message });
    }
  });

  return router;
}
