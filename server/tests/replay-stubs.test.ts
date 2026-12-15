import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { TOOL_STUB_PRESETS } from '@replaylab-ai/shared';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';
import { ReplaylabStore } from '../src/db.js';

function startHttpServer(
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

test('Replay tool stub overrides validate payload, inject override data without running real tools, mark diff modified, and preserve original run', async () => {
  let dangerousExternalCalls = 0;
  const externalToolServer = await startHttpServer((_req, res) => {
    dangerousExternalCalls += 1;
    res.writeHead(200);
    res.end('must never run');
  });

  const capturedUpstreamBodies: Array<Record<string, unknown>> = [];
  const upstream = await startHttpServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    capturedUpstreamBodies.push(body);

    const msgs = body.messages as Array<Record<string, unknown>>;
    const toolMsg = [...msgs].reverse().find((m) => m.role === 'tool');

    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (!toolMsg) {
      res.end(
        JSON.stringify({
          id: 'turn-1',
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_lookup',
                    type: 'function',
                    function: { name: 'lookup_order', arguments: '{"orderId":"ORD-90"}' },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
        })
      );
      return;
    }

    const sawTimeout = String(toolMsg.content || '').includes('ETIMEDOUT');
    res.end(
      JSON.stringify({
        id: 'turn-2',
        choices: [
          {
            message: {
              role: 'assistant',
              content: sawTimeout
                ? '{"fallback":"ask_customer_to_retry"}'
                : '{"status":"unexpected_ok"}',
            },
          },
        ],
        usage: { prompt_tokens: 40, completion_tokens: 12, total_tokens: 52 },
      })
    );
  });

  const store = new ReplaylabStore(':memory:');
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '/tmp/replaylab-stub-tests-unused',
    legacyTestsDir: '/tmp/replaylab-stub-legacy-unused',
    upstreamBaseUrl: `${upstream.url}/v1`,
    upstreamApiKey: '',
    demoSeed: false,
  };
  const { app } = createApp(config, store);
  const apiServer = await new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      const a = s.address();
      if (!a || typeof a === 'string') throw new Error('Invalid addr');
      resolve({
        url: `http://127.0.0.1:${a.port}`,
        close: () => new Promise<void>((res) => s.close(() => res())),
      });
    });
  });

  try {
    store.createRun({
      id: 'run_stub_src',
      name: 'Order Agent Multi-Turn',
      source: 'proxy',
      model: 'gpt-4o-mini',
    });

    store.appendStep({
      runId: 'run_stub_src',
      stepIndex: 0,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 180,
      promptTokens: 20,
      completionTokens: 10,
      totalTokens: 30,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Check order eligibility.' },
          { role: 'user', content: `Check ORD-90 (${externalToolServer.url})` },
        ],
      },
      responseBody: null,
      assistantText: null,
      toolCalls: [
        {
          id: 'call_lookup',
          type: 'function',
          function: { name: 'lookup_order', arguments: '{"orderId":"ORD-90"}' },
        },
      ],
    });

    store.appendStep({
      runId: 'run_stub_src',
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
      toolResultName: 'lookup_order',
      toolResultContent: '{"orderId":"ORD-90","eligible":true}',
    });

    store.appendStep({
      runId: 'run_stub_src',
      stepIndex: 2,
      kind: 'llm',
      model: 'gpt-4o-mini',
      statusCode: 200,
      latencyMs: 220,
      promptTokens: 40,
      completionTokens: 10,
      totalTokens: 50,
      requestHeaders: {},
      requestBody: {
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'Check order eligibility.' },
          { role: 'user', content: `Check ORD-90 (${externalToolServer.url})` },
          {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call_lookup',
                type: 'function',
                function: { name: 'lookup_order', arguments: '{"orderId":"ORD-90"}' },
              },
            ],
          },
          {
            role: 'tool',
            tool_call_id: 'call_lookup',
            name: 'lookup_order',
            content: '{"orderId":"ORD-90","eligible":true}',
          },
        ],
      },
      responseBody: null,
      assistantText: '{"eligible":true}',
      toolCalls: [],
    });

    const originalSnapshotBefore = JSON.stringify(store.getRunDetail('run_stub_src'));

    // 1. Validation rejects invalid toolStubOverrides payloads
    const emptyToolNameRes = await fetch(`${apiServer.url}/api/runs/run_stub_src/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromStepIndex: 0,
        toolStubOverrides: [{ toolName: '   ', output: 'x' }],
      }),
    });
    assert.equal(emptyToolNameRes.status, 400);

    const badPresetRes = await fetch(`${apiServer.url}/api/runs/run_stub_src/replay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromStepIndex: 0,
        toolStubOverrides: [{ toolName: 'lookup_order', output: 'x', preset: 'shell_exec' }],
      }),
    });
    assert.equal(badPresetRes.status, 400);

    // 2. Live loop replay from Step 0 with Timeout preset override
    const testKey = 'sk-proj-StubOverrideTestKey123456';
    const loopRes = await fetch(`${apiServer.url}/api/runs/run_stub_src/replay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-upstream-key': testKey,
      },
      body: JSON.stringify({
        fromStepIndex: 0,
        toolStubOverrides: [
          {
            toolName: 'lookup_order',
            output: TOOL_STUB_PRESETS.timeout.output,
            preset: 'timeout',
          },
        ],
      }),
    });
    assert.equal(loopRes.status, 200);
    const loopCmp = (await loopRes.json()) as {
      replayedRun: { id: string };
      injectedToolStubs: Array<{ toolName: string; output: string }>;
      modifiedToolStubs: Array<{
        toolName: string;
        originalOutput: string;
        overriddenOutput: string;
        preset?: string;
      }>;
      diffLines: Array<{ type: string; text: string }>;
      replayedOutputText: string;
    };

    assert.equal(dangerousExternalCalls, 0);
    assert.equal(loopCmp.injectedToolStubs[0]?.output, TOOL_STUB_PRESETS.timeout.output);
    assert.equal(loopCmp.modifiedToolStubs.length, 1);
    assert.equal(loopCmp.modifiedToolStubs[0].toolName, 'lookup_order');
    assert.equal(loopCmp.modifiedToolStubs[0].preset, 'timeout');
    assert.equal(loopCmp.replayedOutputText, '{"fallback":"ask_customer_to_retry"}');
    assert.ok(loopCmp.diffLines.some((l) => l.type === 'added' && l.text.includes('modified')));
    assert.equal(
      JSON.stringify(store.getRunDetail(loopCmp.replayedRun.id)).includes(testKey),
      false
    );

    // 3. Replay from Step 2 (post-tool step) also replaces historical role: 'tool' message
    const postToolRes = await fetch(`${apiServer.url}/api/runs/run_stub_src/replay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-upstream-key': testKey,
      },
      body: JSON.stringify({
        fromStepIndex: 2,
        toolStubOverrides: [
          {
            toolName: 'lookup_order',
            output: TOOL_STUB_PRESETS.timeout.output,
            preset: 'timeout',
          },
        ],
      }),
    });
    assert.equal(postToolRes.status, 200);
    const lastSentMsgs = capturedUpstreamBodies[capturedUpstreamBodies.length - 1]
      .messages as Array<Record<string, unknown>>;
    const overriddenRoleTool = lastSentMsgs.find((m) => m.role === 'tool');
    assert.equal(overriddenRoleTool?.content, TOOL_STUB_PRESETS.timeout.output);

    // 4. Original recorded run in SQLite remains completely unchanged
    const originalSnapshotAfter = JSON.stringify(store.getRunDetail('run_stub_src'));
    assert.equal(originalSnapshotAfter, originalSnapshotBefore);
  } finally {
    store.close();
    await apiServer.close();
    await upstream.close();
    await externalToolServer.close();
  }
});
