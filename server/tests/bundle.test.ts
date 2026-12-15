import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_REPLAYLAB_BUNDLE_BYTES,
  REPLAYLAB_BUNDLE_FORMAT,
  REPLAYLAB_BUNDLE_VERSION,
} from '@replaylab-ai/shared';
import { createApp } from '../src/app.js';
import { buildExportBundle, resolveSafeBundleOutputPath } from '../src/bundle.js';
import { runCli } from '../src/cli.js';
import type { ReplaylabConfig } from '../src/config.js';
import { ReplaylabStore } from '../src/db.js';

function startExpressServer(app: ReturnType<typeof createApp>['app']): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid address');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

function makeConfig(dbPath = ':memory:'): ReplaylabConfig {
  return {
    host: '127.0.0.1',
    port: 0,
    dbPath,
    testsDir: '/tmp/replaylab-bundle-tests-unused',
    legacyTestsDir: '/tmp/replaylab-bundle-legacy-unused',
    upstreamBaseUrl: 'https://api.openai.com/v1',
    upstreamApiKey: '',
    demoSeed: false,
  };
}

test('Export and import round trip re-redacts secrets, validates strict schemas, enforces limits, and blocks path traversal', async () => {
  const store = new ReplaylabStore(':memory:');
  const { app } = createApp(makeConfig(), store);
  const srv = await startExpressServer(app);

  try {
    const rawSecret = 'sk-proj-LeakedExportSecretValue987654321';
    const rawBearer = 'Bearer sk-bearer-leaked-token-1234567890';

    const run = store.createRun({
      id: 'run_bundle_src',
      name: `Refund Check ${rawSecret}`,
      source: 'proxy',
      model: 'gpt-4o-mini',
      tags: ['refund'],
    });

    store.appendStep({
      runId: run.id,
      stepIndex: 0,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 120,
      promptTokens: 30,
      completionTokens: 12,
      totalTokens: 42,
      requestHeaders: { authorization: rawBearer },
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Return JSON' },
          { role: 'user', content: `Lookup ORD-42 (${rawSecret})` },
        ],
      },
      responseBody: { ok: true },
      assistantText: 'Calling lookup_order',
      toolCalls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'lookup_order', arguments: '{"orderId":"ORD-42"}' },
        },
      ],
      errorMessage: null,
      streamed: false,
    });

    store.appendStep({
      runId: run.id,
      stepIndex: 1,
      kind: 'tool_stub',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Lookup ORD-42' }],
      },
      responseBody: null,
      assistantText: null,
      toolCalls: [],
      toolResultName: 'lookup_order',
      toolResultContent: '{"orderId":"ORD-42","eligible":true}',
      errorMessage: null,
      streamed: false,
    });

    // Simulate stale unredacted secret sitting inside stored row directly,
    // proving export re-redacts even if storage had legacy/raw sensitive tokens.
    const directRow = store.getRunDetail(run.id)!;
    directRow.steps[0].assistantText = `Token echoed: ${rawSecret}`;
    directRow.steps[0].requestHeaders = { authorization: rawBearer };
    const manuallyReRedacted = buildExportBundle(directRow);
    assert.equal(JSON.stringify(manuallyReRedacted).includes(rawSecret), false);
    assert.equal(JSON.stringify(manuallyReRedacted).includes(rawBearer), false);

    // 1. GET /api/runs/:id/export
    const exportRes = await fetch(`${srv.url}/api/runs/${run.id}/export`);
    assert.equal(exportRes.status, 200);
    assert.match(
      exportRes.headers.get('content-disposition') || '',
      /run_bundle_src\.replaylab-bundle\.json/
    );
    const exported = (await exportRes.json()) as Record<string, unknown>;
    assert.equal(exported.format, REPLAYLAB_BUNDLE_FORMAT);
    assert.equal(exported.version, REPLAYLAB_BUNDLE_VERSION);
    assert.equal(JSON.stringify(exported).includes(rawSecret), false);
    assert.equal(JSON.stringify(exported).includes(rawBearer), false);

    // 2. Round trip via POST /api/runs/import marks imported run as imported
    const importRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exported),
    });
    assert.equal(importRes.status, 201);
    const importedDetail = (await importRes.json()) as {
      run: { id: string; source: string; tags: string[] };
      steps: Array<{ stepIndex: number; kind: string; toolResultName: string | null }>;
    };
    assert.notEqual(importedDetail.run.id, run.id);
    assert.equal(importedDetail.run.source, 'imported');
    assert.ok(importedDetail.run.tags.includes('imported'));
    assert.equal(importedDetail.steps.length, 2);
    assert.equal(importedDetail.steps[1].toolResultName, 'lookup_order');

    // 3. Reject unknown fields (.strict() enforcement)
    const unknownFieldBundle = { ...exported, evilScript: 'process.exit(1)' };
    const unknownRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(unknownFieldBundle),
    });
    assert.equal(unknownRes.status, 400);

    // 4. Reject bad types
    const badTypeBundle = { ...exported, steps: 'not-an-array' };
    const badTypeRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(badTypeBundle),
    });
    assert.equal(badTypeRes.status, 400);

    // 5. Reject malformed JSON
    const malformedRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"format":"replaylab-bundle",',
    });
    assert.ok(malformedRes.status >= 400 && malformedRes.status < 500);

    // 6. Reject wrong version
    const wrongVersionRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...exported, version: 2 }),
    });
    assert.equal(wrongVersionRes.status, 400);
    const wrongVersionJson = (await wrongVersionRes.json()) as { error: string };
    assert.match(wrongVersionJson.error, /Unsupported bundle version/i);

    // 7. Reject oversized file (> 2 MB)
    const oversizedBundle = structuredClone(exported) as {
      steps: Array<{ assistantText: string | null }>;
    };
    oversizedBundle.steps[0].assistantText = 'x'.repeat(MAX_REPLAYLAB_BUNDLE_BYTES + 1024);
    const oversizedRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(oversizedBundle),
    });
    assert.equal(oversizedRes.status, 413);

    // 8. Imported bundle containing raw secret still gets scrubbed before saving
    const leakyImport = structuredClone(exported) as {
      run: { name: string };
    };
    leakyImport.run.name = `Shared bug report ${rawSecret}`;
    const leakyRes = await fetch(`${srv.url}/api/runs/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(leakyImport),
    });
    assert.equal(leakyRes.status, 201);
    const leakyJson = await leakyRes.json();
    assert.equal(JSON.stringify(leakyJson).includes(rawSecret), false);
  } finally {
    store.close();
    await srv.close();
  }
});

test('CLI export and import refuse writes outside data folder and enforce bundle size limits', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-cli-bundle-'));
  const dataDir = path.join(tempRoot, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'replaylab.db');

  const store = new ReplaylabStore(dbPath);
  store.createRun({
    id: 'run_cli_export',
    name: 'CLI Export Test',
    source: 'proxy',
    model: 'gpt-4o-mini',
  });
  store.appendStep({
    runId: 'run_cli_export',
    stepIndex: 0,
    kind: 'llm',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 50,
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    requestHeaders: {},
    requestBody: {
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'hi' }],
    },
    responseBody: { ok: true },
    assistantText: 'hello',
    toolCalls: [],
    errorMessage: null,
    streamed: false,
  });
  store.close();

  const prevDbEnv = process.env.REPLAYLAB_DB_PATH;
  process.env.REPLAYLAB_DB_PATH = dbPath;

  try {
    // Refuses path traversal outside dataDir
    assert.throws(
      () => resolveSafeBundleOutputPath(dataDir, '../escape.replaylab-bundle.json'),
      /Refusing to write outside data directory/i
    );
    const badCliOut = await runCli([
      '--export',
      'run_cli_export',
      '--out',
      path.join(tempRoot, 'outside.replaylab-bundle.json'),
    ]);
    assert.equal(badCliOut.exitCode, 1);
    assert.equal(fs.existsSync(path.join(tempRoot, 'outside.replaylab-bundle.json')), false);

    // Exports cleanly inside dataDir via --export flag
    const okExport = await runCli([
      '--export',
      'run_cli_export',
      '--out',
      'shared-case.replaylab-bundle.json',
    ]);
    assert.equal(okExport.exitCode, 0);
    const exportedFile = path.join(dataDir, 'shared-case.replaylab-bundle.json');
    assert.equal(fs.existsSync(exportedFile), true);

    // Imports cleanly via --import flag and marks source=imported
    const okImport = await runCli(['--import', exportedFile]);
    assert.equal(okImport.exitCode, 0);

    const checkStore = new ReplaylabStore(dbPath);
    try {
      const runs = checkStore.listRuns({ source: 'imported' });
      assert.equal(runs.length, 1);
      assert.equal(runs[0].source, 'imported');
    } finally {
      checkStore.close();
    }

    // Rejects oversized file in CLI --import
    const hugeFile = path.join(tempRoot, 'huge.replaylab-bundle.json');
    fs.writeFileSync(hugeFile, ' '.repeat(MAX_REPLAYLAB_BUNDLE_BYTES + 128), 'utf8');
    const hugeRes = await runCli(['--import', hugeFile]);
    assert.equal(hugeRes.exitCode, 1);
  } finally {
    if (prevDbEnv === undefined) delete process.env.REPLAYLAB_DB_PATH;
    else process.env.REPLAYLAB_DB_PATH = prevDbEnv;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
