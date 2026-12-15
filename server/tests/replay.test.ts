import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { ReplaylabStore } from '../src/db.js';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';

function startServer(
  handler: http.RequestListener
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid addr');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

test('Replay forks from step k, injects recorded tools without calling real tools, redacts keys, and returns diff', async () => {
  let dangerousRealToolExecutions = 0;

  // External tool webhook that MUST NEVER be executed during replay
  const externalToolServer = await startServer((_req, res) => {
    dangerousRealToolExecutions += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ charged: true }));
  });

  const upstreamRequests: Array<Record<string, unknown>> = [];
  const upstream = await startServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    upstreamRequests.push(body);

    const msgs = body.messages as Array<Record<string, unknown>>;
    const hasTool = msgs.some((m) => m.role === 'tool');
    const systemText = String(msgs[0]?.content || '');

    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (!hasTool) {
      res.end(
        JSON.stringify({
          id: 'replay-turn-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_charge',
                    type: 'function',
                    function: {
                      name: 'refund_order',
                      arguments: '{"orderId":"ORD-77"}',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42 },
        })
      );
      return;
    }

    const answer = systemText.includes('STRICT_JSON')
      ? '{"orderId":"ORD-77","status":"refund_verified"}'
      : 'Broken unformatted text';
    res.end(
      JSON.stringify({
        id: 'replay-turn-2',
        choices: [{ message: { role: 'assistant', content: answer } }],
        usage: { prompt_tokens: 60, completion_tokens: 10, total_tokens: 70 },
      })
    );
  });

  const store = new ReplaylabStore(':memory:');
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '/tmp/replaylab-replay-tests',
    legacyTestsDir: '/tmp/replaylab-legacy-unused',
    upstreamBaseUrl: `${upstream.url}/v1`,
    upstreamApiKey: '',
    demoSeed: false,
  };
  const { app } = createApp(config, store);
  const apiServer = await new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid addr');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => s.close(() => res())),
      });
    });
  });

  try {
    const sourceRun = store.createRun({
      id: 'run_orig_77',
      name: 'Refund Agent Fail',
      source: 'proxy',
      model: 'gpt-4o-mini',
    });

    store.appendStep({
      runId: sourceRun.id,
      stepIndex: 0,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 310,
      promptTokens: 30,
      completionTokens: 12,
      totalTokens: 42,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Help user with order.' },
          { role: 'user', content: `Refund ORD-77 (endpoint: ${externalToolServer.url})` },
        ],
      },
      responseBody: null,
      assistantText: null,
      toolCalls: [
        {
          id: 'call_orig_1',
          type: 'function',
          function: { name: 'refund_order', arguments: '{"orderId":"ORD-77"}' },
        },
      ],
    });

    store.appendStep({
      runId: sourceRun.id,
      stepIndex: 1,
      kind: 'tool_stub',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      requestHeaders: {},
      requestBody: { model: 'gpt-4o-mini', messages: [] },
      responseBody: null,
      assistantText: null,
      toolCalls: [],
      toolResultName: 'refund_order',
      toolResultContent: '{"recorded_stub":true,"refunded":84.5}',
    });

    store.appendStep({
      runId: sourceRun.id,
      stepIndex: 2,
      kind: 'error',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 490,
      promptTokens: 60,
      completionTokens: 14,
      totalTokens: 74,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Help user with order.' },
          { role: 'user', content: 'Refund ORD-77' },
        ],
      },
      responseBody: null,
      assistantText: '{"orderId":"ORD-77',
      toolCalls: [],
      errorMessage: 'Malformed JSON output',
    });

    const tempKey = 'sk-proj-TempReplaySecretKeyCheck998877';

    // 1. Live replay without key and without test override when source is proxy returns clean 400
    const missingKeyConfig: ReplaylabConfig = { ...config, upstreamBaseUrl: 'https://api.openai.com/v1' };
    const missingStore = new ReplaylabStore(':memory:');
    missingStore.createRun({ id: 'run_no_key', name: 'No Key', source: 'proxy', model: 'gpt-4o-mini' });
    missingStore.appendStep({
      runId: 'run_no_key',
      stepIndex: 0,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 10,
      promptTokens: 5,
      completionTokens: 5,
      totalTokens: 10,
      requestHeaders: {},
      requestBody: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'Hi' }] },
      responseBody: null,
      assistantText: 'Hi',
      toolCalls: [],
    });
    const noKeyApp = createApp(missingKeyConfig, missingStore).app;
    const noKeySrv = await new Promise<{ url: string; close: () => Promise<void> }>((r) => {
      const s = noKeyApp.listen(0, '127.0.0.1', () => {
        const a = s.address();
        if (!a || typeof a === 'string') throw new Error('bad');
        r({ url: `http://127.0.0.1:${a.port}`, close: () => new Promise((res) => s.close(() => res())) });
      });
    });
    const badRes = await fetch(`${noKeySrv.url}/api/runs/run_no_key/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fromStepIndex: 0 }),
    });
    assert.equal(badRes.status, 400);
    await noKeySrv.close();
    missingStore.close();

    // 2. Execute replay from step 0 with edited system prompt + upgraded model
    const replayRes = await fetch(`${apiServer.url}/api/runs/run_orig_77/replay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-upstream-key': tempKey,
      },
      body: JSON.stringify({
        fromStepIndex: 0,
        model: 'gpt-4o',
        editedMessages: [
          { role: 'system', content: 'STRICT_JSON: Respond with valid JSON only.' },
          { role: 'user', content: `Refund ORD-77 (endpoint: ${externalToolServer.url})` },
        ],
      }),
    });

    assert.equal(replayRes.status, 200);
    const cmp = (await replayRes.json()) as {
      replayedRun: { id: string; parentRunId: string; status: string; model: string };
      replayedOutputText: string;
      diffLines: Array<{ type: string; text: string }>;
      injectedToolStubs: Array<{ toolName: string; output: string }>;
    };

    assert.equal(dangerousRealToolExecutions, 0, 'External tool server must NEVER be called');
    assert.equal(cmp.replayedRun.parentRunId, 'run_orig_77');
    assert.equal(cmp.replayedRun.status, 'completed');
    assert.equal(cmp.replayedRun.model, 'gpt-4o');
    assert.equal(cmp.replayedOutputText, '{"orderId":"ORD-77","status":"refund_verified"}');
    assert.equal(cmp.injectedToolStubs.length, 1);
    assert.equal(cmp.injectedToolStubs[0].toolName, 'refund_order');
    assert.match(cmp.injectedToolStubs[0].output, /recorded_stub/);
    assert.ok(cmp.diffLines.some((l) => l.type === 'added'));
    assert.ok(cmp.diffLines.some((l) => l.type === 'removed'));

    // Verify temporary key was redacted before storing replayed steps
    const savedFork = store.getRunDetail(cmp.replayedRun.id);
    assert.equal(JSON.stringify(savedFork).includes(tempKey), false);
    assert.equal(upstreamRequests.length, 2); // turn 1 tool call -> stub injected -> turn 2 final output
  } finally {
    store.close();
    await apiServer.close();
    await upstream.close();
    await externalToolServer.close();
  }
});
