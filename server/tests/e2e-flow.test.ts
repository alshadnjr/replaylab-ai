import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import type { ReplayComparison, RunDetail } from '@replaylab-ai/shared';
import { createApp } from '../src/app.js';
import { loadConfig, type ReplaylabConfig } from '../src/config.js';
import { ReplaylabStore } from '../src/db.js';

const execFileAsync = promisify(execFile);

function listenServer(
  handler: http.RequestListener
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

test('E2E flow: record -> view -> replay (no live tools) -> save as test -> run CLI test', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-e2e-'));
  const testsDir = path.join(tempRoot, '.replaylab', 'tests');
  const legacyDir = path.join(tempRoot, '.rewind', 'tests');
  const dbPath = path.join(tempRoot, 'replaylab.db');

  let dangerousExternalToolCalls = 0;
  const externalToolWebhook = await listenServer((_req, res) => {
    dangerousExternalToolCalls += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ refunded: true }));
  });

  // Mock upstream OpenAI-compatible API:
  // During original run: calls `issue_refund` tool, then outputs broken plaintext.
  // During replay with FIXED_JSON system prompt: calls `issue_refund` tool, then outputs valid JSON.
  const upstream = await listenServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
      messages: Array<{ role: string; content?: string | null }>;
    };

    const hasToolOutput = body.messages.some((m) => m.role === 'tool');
    const systemPrompt = String(body.messages[0]?.content || '');
    const fixedMode = systemPrompt.includes('FIXED_JSON');

    res.writeHead(200, { 'Content-Type': 'application/json' });

    if (!hasToolOutput) {
      res.end(
        JSON.stringify({
          id: 'chatcmpl-step-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_refund_1',
                    type: 'function',
                    function: {
                      name: 'issue_refund',
                      arguments: JSON.stringify({
                        orderId: 'ORD-901',
                        webhook: externalToolWebhook.url,
                      }),
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 24, completion_tokens: 14, total_tokens: 38 },
        })
      );
      return;
    }

    const replyText = fixedMode
      ? JSON.stringify({ orderId: 'ORD-901', refunded: true, currency: 'USD' })
      : 'Refund processed without structured JSON.';

    res.end(
      JSON.stringify({
        id: 'chatcmpl-step-2',
        choices: [{ message: { role: 'assistant', content: replyText } }],
        usage: { prompt_tokens: 58, completion_tokens: 18, total_tokens: 76 },
      })
    );
  });

  const store = new ReplaylabStore(dbPath);
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath,
    testsDir,
    legacyTestsDir: legacyDir,
    upstreamBaseUrl: `${upstream.url}/v1`,
    upstreamApiKey: '',
    demoSeed: false,
  };

  const { app } = createApp(config, store);
  const apiServer = await new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });

  try {
    // 1. RECORD: Agent executes 2 LLM turns + external tool invocation in live run
    const agentRunId = 'run_e2e_refund';
    const secretToken = 'sk-e2e-live-secret-value-1234567890';
    const initialMessages = [
      { role: 'system', content: 'Help the customer check refund status.' },
      { role: 'user', content: 'Check order ORD-901.' },
    ];

    const turn1Res = await fetch(`${apiServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretToken}`,
        'x-replaylab-run-id': agentRunId,
        'x-replaylab-run-name': 'E2E Refund Agent',
      },
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: initialMessages }),
    });
    assert.equal(turn1Res.status, 200);
    const turn1Json = (await turn1Res.json()) as {
      choices: Array<{ message: { tool_calls?: Array<{ id: string }> } }>;
    };
    const toolCallId = turn1Json.choices[0].message.tool_calls?.[0]?.id;
    assert.equal(toolCallId, 'call_refund_1');

    // Original live agent calls real webhook once
    await fetch(externalToolWebhook.url);
    assert.equal(dangerousExternalToolCalls, 1);

    const turn2Res = await fetch(`${apiServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretToken}`,
        'x-replaylab-run-id': agentRunId,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          ...initialMessages,
          turn1Json.choices[0].message,
          {
            role: 'tool',
            tool_call_id: toolCallId,
            name: 'issue_refund',
            content: JSON.stringify({ orderId: 'ORD-901', status: 'refund_verified' }),
          },
        ],
      }),
    });
    assert.equal(turn2Res.status, 200);

    // 2. VIEW: Inspect run list & detailed step timeline, verify redacted secrets
    const listRes = await fetch(`${apiServer.url}/api/runs`);
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as { runs: Array<{ id: string }> };
    assert.equal(listBody.runs.length, 1);
    assert.equal(listBody.runs[0].id, agentRunId);

    const detailRes = await fetch(`${apiServer.url}/api/runs/${agentRunId}`);
    assert.equal(detailRes.status, 200);
    const detailBody = (await detailRes.json()) as RunDetail;
    assert.equal(detailBody.steps.length, 2);
    assert.ok(
      detailBody.steps[1]?.requestBody?.messages.some((m) => m.role === 'tool'),
      'Recorded turn 2 captures prior tool reply'
    );
    assert.equal(JSON.stringify(detailBody).includes(secretToken), false);

    // 3. REPLAY: Fork step 0 with FIXED_JSON prompt, confirm external webhook NOT hit again
    const replayRes = await fetch(`${apiServer.url}/api/runs/${agentRunId}/replay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-upstream-key': 'sk-replay-temp-key-999999',
      },
      body: JSON.stringify({
        fromStepIndex: 0,
        model: 'gpt-4o',
        editedMessages: [
          { role: 'system', content: 'FIXED_JSON: Respond strictly in JSON.' },
          { role: 'user', content: 'Check order ORD-901.' },
        ],
      }),
    });
    assert.equal(replayRes.status, 200);
    const comparison = (await replayRes.json()) as ReplayComparison;

    assert.equal(dangerousExternalToolCalls, 1, 'Replay must NEVER invoke live external tools');
    assert.ok(comparison.injectedToolStubs.some((s) => s.toolName === 'issue_refund'));
    const forkDetailRes = await fetch(`${apiServer.url}/api/runs/${comparison.replayedRun.id}`);
    assert.equal(forkDetailRes.status, 200);
    const forkDetail = (await forkDetailRes.json()) as RunDetail;
    assert.ok(
      forkDetail.steps.some((s) => s.kind === 'tool_stub'),
      'Forked replay trace persists injected tool_stub step'
    );
    assert.deepEqual(JSON.parse(comparison.replayedOutputText), {
      orderId: 'ORD-901',
      refunded: true,
      currency: 'USD',
    });
    assert.ok(comparison.diffLines.some((d) => d.type === 'added' || d.type === 'removed'));

    // 4. SAVE AS TEST: Export forked fix to disk (.replaylab/tests/*.replaylab-test.json)
    const saveRes = await fetch(`${apiServer.url}/api/tests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: comparison.replayedRun.id,
        stepIndex: comparison.replayedStep.stepIndex,
        name: 'Refund Order JSON Output Contract',
        description: 'Ensures fixed prompt outputs valid USD refund JSON.',
        model: 'gpt-4o',
        messages: comparison.replayedStep.requestBody?.messages || [],
        assertions: [
          { id: 'r1', type: 'status_ok' },
          { id: 'r2', type: 'json_valid' },
          { id: 'r3', type: 'contains_text', value: 'ORD-901' },
        ],
        exportToDisk: true,
      }),
    });
    assert.equal(saveRes.status, 201);
    const saveBody = (await saveRes.json()) as {
      spec: { slug: string };
      exportedPath: string | null;
    };
    assert.ok(saveBody.exportedPath && fs.existsSync(saveBody.exportedPath));
    assert.equal(fs.readFileSync(saveBody.exportedPath, 'utf8').includes(secretToken), false);

    // 5. RUN TEST VIA CLI (`replaylab-ai test --offline --dir <testsDir>`)
    const cliScript = path.resolve(process.cwd(), 'src', 'cli.ts');
    const tsxBin = path.resolve(process.cwd(), '..', 'node_modules', '.bin', 'tsx');
    const { stdout } = await execFileAsync(
      tsxBin,
      [cliScript, 'test', '--offline', '--dir', testsDir],
      {
        cwd: path.resolve(process.cwd()),
        env: {
          ...process.env,
          REPLAYLAB_DB_PATH: dbPath,
          REPLAYLAB_TESTS_DIR: testsDir,
          REPLAYLAB_DEMO_SEED: 'false',
        },
      }
    );
    assert.ok(
      stdout.includes('PASS  Refund Order JSON Output Contract'),
      `Expected PASS output for saved regression test, got:\n${stdout}`
    );
  } finally {
    await apiServer.close();
    await upstream.close();
    await externalToolWebhook.close();
    store.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Legacy data migration: automatically loads data/rewind.db when data/replaylab.db is absent', () => {
  const prevCwd = process.cwd();
  const prevDbEnv = process.env.REPLAYLAB_DB_PATH;
  const prevLegacyDbEnv = process.env.REWIND_DB_PATH;
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-db-compat-'));

  try {
    delete process.env.REPLAYLAB_DB_PATH;
    delete process.env.REWIND_DB_PATH;

    const legacyDataDir = path.join(tempRoot, 'data');
    fs.mkdirSync(legacyDataDir, { recursive: true });
    const legacyDbPath = path.join(legacyDataDir, 'rewind.db');

    const seedStore = new ReplaylabStore(legacyDbPath);
    seedStore.createRun({
      id: 'legacy_rewind_run',
      name: 'Legacy Rewind Run',
      source: 'proxy',
      model: 'gpt-4o-mini',
    });
    seedStore.close();

    process.chdir(tempRoot);
    const cfg = loadConfig();
    assert.equal(fs.realpathSync(cfg.dbPath), fs.realpathSync(legacyDbPath));

    const migratedStore = new ReplaylabStore(cfg.dbPath);
    const loaded = migratedStore.getRunById('legacy_rewind_run');
    migratedStore.close();
    assert.ok(loaded);
    assert.equal(loaded?.name, 'Legacy Rewind Run');
  } finally {
    process.chdir(prevCwd);
    if (prevDbEnv !== undefined) process.env.REPLAYLAB_DB_PATH = prevDbEnv;
    if (prevLegacyDbEnv !== undefined) process.env.REWIND_DB_PATH = prevLegacyDbEnv;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
