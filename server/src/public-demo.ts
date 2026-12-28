import type { RequestHandler, Router } from 'express';
import { z } from 'zod';
import type { ReplaylabConfig } from './config.js';
import { ReplaylabStore } from './db.js';
import { seedDemoData } from './demo.js';

export const PROXY_DISABLED_MESSAGE =
  'The model proxy is turned off on this public demo, so nobody sends API keys or prompts to a shared server. Run Replaylab on your own computer to record real agents.';

const RowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));

const DemoCallSchema = z.object({
  method: z.enum(['GET', 'POST', 'DELETE']),
  path: z.string().startsWith('/').max(2000),
  body: z.unknown().optional(),
  state: z
    .object({
      runs: z.array(RowSchema),
      steps: z.array(RowSchema),
      regression_tests: z.array(RowSchema),
    })
    .nullish(),
});

/**
 * Serves the sample data without keeping anything about a visitor. The hosted demo runs as
 * several server copies that share no memory, so a visitor's changes live in their own
 * browser tab: `POST /demo/call` carries them along with a normal API request, and the
 * answer returns the updated copy as `demoState`.
 */
export function createPublicDemoHandler(
  config: ReplaylabConfig,
  createRouter: (store: ReplaylabStore, config: ReplaylabConfig) => Router
): RequestHandler {
  const demoConfig: ReplaylabConfig = {
    ...config,
    upstreamApiKey: '',
    testsDir: '',
    bundledTestsDir: undefined,
    legacyTestsDir: '',
    publicDemo: true,
  };
  const createSampleStore = (): ReplaylabStore => {
    const store = new ReplaylabStore(':memory:');
    seedDemoData(store);
    return store;
  };
  const samples = createRouter(createSampleStore(), demoConfig);

  return (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method === 'GET' || req.method === 'HEAD') {
      samples(req, res, next);
      return;
    }

    if (req.method !== 'POST' || req.path !== '/demo/call') {
      // A direct change works on a throwaway copy, so it can never affect other visitors.
      const store = createSampleStore();
      res.on('close', () => store.close());
      createRouter(store, demoConfig)(req, res, next);
      return;
    }

    const call = DemoCallSchema.safeParse(req.body);
    if (!call.success) {
      res.status(400).json({ error: 'Invalid demo request' });
      return;
    }
    const { method, path, body, state } = call.data;
    let store: ReplaylabStore;
    if (state) {
      store = new ReplaylabStore(':memory:');
      try {
        store.restore(state);
      } catch {
        store.close();
        res.status(400).json({ error: 'The saved demo data is damaged. Open the demo in a new tab.' });
        return;
      }
    } else {
      store = createSampleStore();
    }
    res.on('close', () => store.close());

    const sendJson = res.json.bind(res);
    res.json = (demoResult: unknown) =>
      sendJson({
        demoResult,
        demoState: method !== 'GET' && res.statusCode < 400 ? store.snapshot() : null,
      });
    req.method = method;
    req.url = path;
    req.body = body;
    createRouter(store, demoConfig)(req, res, next);
  };
}
