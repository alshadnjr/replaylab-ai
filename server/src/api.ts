import type { Request, Response, Router } from 'express';
import express from 'express';
import { z } from 'zod';
import {
  MAX_REPLAYLAB_BUNDLE_BYTES,
  normalizeApiKeyInput,
  normalizeModelName,
  normalizeSearchQuery,
  type AssertionRule,
  type ChatMessage,
  type ReplayPayload,
} from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import type { ReplaylabStore } from './db.js';
import {
  BundleValidationError,
  buildExportBundle,
  importUntrustedBundle,
  sanitizeBundleFilename,
} from './bundle.js';
import { executeReplay, type ReplayError } from './replay.js';
import {
  createTestSpecFromRun,
  exportTestSpecToDisk,
  loadTestSpecsFromDisk,
  removeTestSpecFromDisk,
  runRegressionSpec,
} from './regression.js';
import { seedDemoData } from './demo.js';
import { scopeServerKey } from './upstream.js';

const ToolStubOverrideSchema = z
  .object({
    toolName: z.string().trim().min(1).max(160),
    output: z.string().max(200_000),
    preset: z.enum(['custom', 'timeout', 'rate_limit', 'malformed_payload']).optional(),
  })
  .strict();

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
  toolStubOverrides: z.array(ToolStubOverrideSchema).max(32).optional(),
});

const SaveTestBodySchema = z.object({
  runId: z.string().min(1),
  stepIndex: z.number().int().min(0),
  name: z.string().min(1).max(120),
  description: z.string().max(400).default(''),
  model: z.string().min(1),
  messages: z.array(z.any()).min(1),
  assertions: z
    .array(
      z.object({
        id: z.string().min(1),
        type: z.enum([
          'status_ok',
          'json_valid',
          'contains_text',
          'not_contains_text',
          'tool_called',
          'max_latency_ms',
          'max_tokens',
        ]),
        value: z.union([z.string(), z.number()]).optional(),
        description: z.string().optional(),
      })
    )
    .min(1)
    // An empty text matches every answer, so the check would always pass.
    .refine(
      (rules) =>
        rules.every(
          (r) =>
            !['contains_text', 'not_contains_text', 'tool_called'].includes(r.type) ||
            String(r.value ?? '').trim() !== ''
        ),
      'A text or tool check needs a value'
    ),
  exportToDisk: z.boolean().default(true),
});

export function createApiRouter(store: ReplaylabStore, config: ReplaylabConfig): Router {
  const router = express.Router();

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      host: config.host,
      port: config.port,
      upstreamConfigured: Boolean(config.upstreamApiKey),
      upstreamBaseUrl: config.upstreamBaseUrl,
      serverless: Boolean(config.serverless),
      publicDemo: Boolean(config.publicDemo),
    });
  });

  if (config.publicDemo) {
    // Nothing on the shared demo server may take in someone's traces or API key.
    router.use((req: Request, res: Response, next) => {
      const sendsKey =
        req.header('x-replaylab-upstream-key') ||
        req.header('x-rewind-upstream-key') ||
        req.header('x-replaylab-upstream-url') ||
        req.header('x-rewind-upstream-url');
      if (sendsKey || req.path === '/runs/import' || req.body?.mode === 'live') {
        res.status(403).json({
          error:
            'Not available on the public demo. Run Replaylab on your own computer to use real traces and API keys.',
        });
        return;
      }
      next();
    });
  }

  router.get('/runs', (req: Request, res: Response) => {
    const runs = store.listRuns({
      status: typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : undefined,
      source: typeof req.query.source === 'string' ? req.query.source.trim().toLowerCase() : undefined,
      q: typeof req.query.q === 'string' ? normalizeSearchQuery(req.query.q) : undefined,
    });
    res.json({ runs });
  });

  router.post('/runs/import', (req: Request, res: Response) => {
    const contentLengthHeader = req.header('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REPLAYLAB_BUNDLE_BYTES) {
        res.status(413).json({
          error: `Bundle exceeds maximum allowed size (${MAX_REPLAYLAB_BUNDLE_BYTES} bytes)`,
        });
        return;
      }
    }

    try {
      const imported = importUntrustedBundle(store, req.body);
      res.status(201).json(imported);
    } catch (err) {
      if (err instanceof BundleValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid bundle payload',
      });
    }
  });

  router.get('/runs/:id/export', (req: Request, res: Response) => {
    const detail = store.getRunDetail(String(req.params.id));
    if (!detail) {
      res.status(404).json({ error: 'Run not found' });
      return;
    }
    const bundle = buildExportBundle(detail);
    const filename = sanitizeBundleFilename(detail.run.id);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json(bundle);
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

    const upstreamKey = normalizeApiKeyInput(
      req.header('x-replaylab-upstream-key') || req.header('x-rewind-upstream-key')
    );
    const upstreamUrlHeader =
      req.header('x-replaylab-upstream-url') || req.header('x-rewind-upstream-url');
    const upstreamBaseUrl =
      upstreamUrlHeader && /^https?:\/\//i.test(upstreamUrlHeader.trim())
        ? upstreamUrlHeader.trim()
        : undefined;

    try {
      const comparison = await executeReplay(
        store,
        scopeServerKey(config, upstreamBaseUrl),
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

  router.get('/tests', (_req: Request, res: Response) => {
    const dbTests = store.listRegressionTests();
    const bySlug = new Map(dbTests.map((t) => [t.spec.slug, t]));

    for (const diskSpec of loadTestSpecsFromDisk(
      config.testsDir,
      config.bundledTestsDir,
      config.legacyTestsDir
    )) {
      if (!bySlug.has(diskSpec.slug)) {
        store.saveRegressionTest(diskSpec);
        bySlug.set(diskSpec.slug, { spec: diskSpec, lastResults: null });
      }
    }

    res.json({ tests: Array.from(bySlug.values()) });
  });

  router.post('/tests', (req: Request, res: Response) => {
    const parsed = SaveTestBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid test payload' });
      return;
    }

    try {
      const spec = createTestSpecFromRun(store, {
        runId: parsed.data.runId,
        stepIndex: parsed.data.stepIndex,
        name: parsed.data.name.trim(),
        description: parsed.data.description.trim(),
        model: normalizeModelName(parsed.data.model, 'gpt-4o-mini'),
        messages: parsed.data.messages as ChatMessage[],
        assertions: parsed.data.assertions as AssertionRule[],
        exportToDisk: parsed.data.exportToDisk,
      });

      const saved = store.saveRegressionTest(spec);
      const exportedPath = parsed.data.exportToDisk && !config.publicDemo
        ? exportTestSpecToDisk(config.testsDir, saved)
        : null;

      res.status(201).json({ spec: saved, exportedPath });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Could not save test' });
    }
  });

  router.post('/tests/run', async (req: Request, res: Response) => {
    const mode = req.body?.mode === 'live' ? 'live' : 'offline';
    const upstreamKey = normalizeApiKeyInput(
      req.header('x-replaylab-upstream-key') || req.header('x-rewind-upstream-key')
    );
    const upstreamUrlHeader =
      req.header('x-replaylab-upstream-url') || req.header('x-rewind-upstream-url');
    const upstreamBaseUrl =
      upstreamUrlHeader && /^https?:\/\//i.test(upstreamUrlHeader.trim())
        ? upstreamUrlHeader.trim()
        : undefined;

    const dbTests = store.listRegressionTests();
    const bySlug = new Map(dbTests.map((t) => [t.spec.slug, t.spec]));
    for (const diskSpec of loadTestSpecsFromDisk(
      config.testsDir,
      config.bundledTestsDir,
      config.legacyTestsDir
    )) {
      if (!bySlug.has(diskSpec.slug)) {
        store.saveRegressionTest(diskSpec);
        bySlug.set(diskSpec.slug, diskSpec);
      }
    }

    const specs = Array.from(bySlug.values());
    const results = [];
    let passed = 0;
    let failed = 0;

    for (const spec of specs) {
      const r = await runRegressionSpec(spec, {
        mode,
        config: scopeServerKey(config, upstreamBaseUrl),
        upstreamKey: upstreamKey || undefined,
        upstreamBaseUrl,
      });
      if (r.problems.length === 0) store.updateRegressionTestResult(spec.slug, r.assertions);
      if (r.passed) passed += 1;
      else failed += 1;
      results.push(r);
    }

    res.json({ passed, failed, results });
  });

  router.delete('/tests/:id', (req: Request, res: Response) => {
    const idOrSlug = String(req.params.id);
    const existing = store
      .listRegressionTests()
      .find((t) => t.spec.id === idOrSlug || t.spec.slug === idOrSlug);
    const deleted = store.deleteRegressionTest(idOrSlug);
    if (!deleted) {
      res.status(404).json({ error: 'Regression test not found' });
      return;
    }
    if (existing) {
      removeTestSpecFromDisk(
        config.testsDir,
        existing.spec.slug,
        config.bundledTestsDir,
        config.legacyTestsDir
      );
    }
    res.json({ deleted: true });
  });

  router.post('/demo/seed', (_req: Request, res: Response) => {
    const out = seedDemoData(store, {
      testsDir: config.testsDir,
      exportSampleTest: false,
    });
    res.json(out);
  });

  router.post('/demo/clear', (_req: Request, res: Response) => {
    store.clearDemoRuns();
    res.json({ cleared: true });
  });

  return router;
}
