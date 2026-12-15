import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ReplaylabStore } from '../src/db.js';
import { createApp } from '../src/app.js';
import { runCli } from '../src/cli.js';
import { loadTestSpecsFromDisk } from '../src/regression.js';
import type { ReplaylabConfig } from '../src/config.js';

test('Save as test exports redacted JSON, preserves legacy .rewind-test.json, and CLI passes/fails exit codes', async () => {
  const tempTestsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-cli-tests-'));
  const tempLegacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rewind-legacy-tests-'));

  const upstream = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    const msgs = body.messages as Array<Record<string, unknown>>;
    const systemText = String(msgs[0]?.content || '');

    res.writeHead(200, { 'Content-Type': 'application/json' });
    const output = systemText.includes('RETURN_BAD_JSON')
      ? '{"broken":'
      : '{"orderId":"ORD-9041","eligible":true}';

    res.end(
      JSON.stringify({
        id: 'test-runner-turn',
        choices: [{ message: { role: 'assistant', content: output } }],
        usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
      })
    );
  });

  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', () => r()));
  const upAddr = upstream.address();
  if (!upAddr || typeof upAddr === 'string') throw new Error('Bad address');
  const upstreamUrl = `http://127.0.0.1:${upAddr.port}`;

  const store = new ReplaylabStore(':memory:');
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: tempTestsDir,
    legacyTestsDir: tempLegacyDir,
    upstreamBaseUrl: `${upstreamUrl}/v1`,
    upstreamApiKey: 'sk-test-env-mock-key-123456',
    demoSeed: false,
  };
  const { app } = createApp(config, store);
  const apiServer = await new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      const a = s.address();
      if (!a || typeof a === 'string') throw new Error('Bad');
      resolve({
        url: `http://127.0.0.1:${a.port}`,
        close: () => new Promise<void>((res) => s.close(() => res())),
      });
    });
  });

  try {
    const run = store.createRun({
      id: 'run_for_test',
      name: 'Valid JSON Run',
      source: 'proxy',
      model: 'gpt-4o-mini',
    });
    const secret = 'sk-proj-LeakedSecretInTestExport99887766';
    store.appendStep({
      runId: run.id,
      stepIndex: 0,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 120,
      promptTokens: 20,
      completionTokens: 10,
      totalTokens: 30,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Respond strictly with JSON.' },
          { role: 'user', content: `Validate ORD-9041 token=${secret}` },
        ],
      },
      responseBody: null,
      assistantText: '{"orderId":"ORD-9041","eligible":true}',
      toolCalls: [],
    });

    // Save passing test
    const saveRes = await fetch(`${apiServer.url}/api/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run.id,
        stepIndex: 0,
        name: 'Order Refund JSON Contract',
        description: 'Ensures valid JSON response with orderId',
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Respond strictly with JSON.' },
          { role: 'user', content: `Validate ORD-9041 token=${secret}` },
        ],
        assertions: [
          { id: 'r1', type: 'status_ok' },
          { id: 'r2', type: 'json_valid' },
          { id: 'r3', type: 'contains_text', value: 'ORD-9041' },
        ],
        exportToDisk: true,
      }),
    });
    assert.equal(saveRes.status, 201);
    const savedBody = (await saveRes.json()) as {
      spec: { slug: string };
      exportedPath: string;
    };
    assert.ok(fs.existsSync(savedBody.exportedPath));
    const diskText = fs.readFileSync(savedBody.exportedPath, 'utf8');
    assert.equal(diskText.includes(secret), false, 'Exported disk test must redact secrets');

    // Run CLI offline -> PASS (exit 0)
    const offlinePass = await runCli(['test', '--offline', '--dir', tempTestsDir]);
    assert.equal(offlinePass.exitCode, 0);
    assert.equal(offlinePass.passed, 1);

    // Run CLI live against mock upstream -> PASS (exit 0)
    const livePass = await runCli([
      'test',
      '--live',
      '--dir',
      tempTestsDir,
      '--upstream',
      `${upstreamUrl}/v1`,
    ]);
    assert.equal(livePass.exitCode, 0);
    assert.equal(livePass.passed, 1);

    // Add a regression test designed to fail json_valid against RETURN_BAD_JSON
    await fetch(`${apiServer.url}/api/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: run.id,
        stepIndex: 0,
        name: 'Broken JSON Catcher',
        description: 'Should fail on invalid JSON',
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'RETURN_BAD_JSON' },
          { role: 'user', content: 'Trigger bad JSON' },
        ],
        assertions: [{ id: 'bad1', type: 'json_valid' }],
        exportToDisk: true,
      }),
    });

    const liveFail = await runCli([
      'test',
      '--live',
      '--dir',
      tempTestsDir,
      '--filter',
      'Broken JSON',
      '--upstream',
      `${upstreamUrl}/v1`,
    ]);
    assert.equal(liveFail.exitCode, 1, 'Failing regression test must return non-zero exit code');
    assert.equal(liveFail.failed, 1);

    // Verify legacy .rewind-test.json files still load cleanly alongside .replaylab-test.json
    const legacySpecPath = path.join(tempLegacyDir, 'legacy-check.rewind-test.json');
    fs.writeFileSync(
      legacySpecPath,
      diskText.replace(savedBody.spec.slug, 'legacy-rewind-compat'),
      'utf8'
    );
    const loadedCombined = loadTestSpecsFromDisk(tempTestsDir, tempLegacyDir);
    assert.ok(loadedCombined.some((s) => s.slug === 'legacy-rewind-compat'));
  } finally {
    store.close();
    await apiServer.close();
    await new Promise<void>((r) => upstream.close(() => r()));
    fs.rmSync(tempTestsDir, { recursive: true, force: true });
    fs.rmSync(tempLegacyDir, { recursive: true, force: true });
  }
});
