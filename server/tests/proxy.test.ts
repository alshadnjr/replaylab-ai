import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { ReplaylabStore } from '../src/db.js';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';

function startHttpServer(
  handler: http.RequestListener
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid address');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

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

function makeConfig(upstreamUrl: string): ReplaylabConfig {
  return {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '/tmp/replaylab-test-unused',
    legacyTestsDir: '/tmp/replaylab-legacy-unused',
    upstreamBaseUrl: `${upstreamUrl}/v1`,
    upstreamApiKey: '',
    demoSeed: false,
  };
}

test('Proxy records multi-step tool loop, redacts secrets, streams SSE, and logs errors', async () => {
  const upstreamCalls: Array<{ authorization: string | undefined; body: Record<string, unknown> }> =
    [];

  const upstream = await startHttpServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
    upstreamCalls.push({ authorization: req.headers.authorization, body: parsed });

    const messages = parsed.messages as Array<Record<string, unknown>>;

    if (parsed.model === 'fail-model') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'Rate limit exceeded on upstream' } }));
      return;
    }

    if (parsed.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: 'Streamed ' }, finish_reason: null }],
        })}\n\n`
      );
      res.write(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: 'answer.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 },
        })}\n\n`
      );
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }

    const hasToolResult = messages.some((m) => m.role === 'tool');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (!hasToolResult) {
      res.end(
        JSON.stringify({
          id: 'chatcmpl-step1',
          model: parsed.model,
          choices: [
            {
              index: 0,
              finish_reason: 'tool_calls',
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_lookup_1',
                    type: 'function',
                    function: {
                      name: 'lookup_order',
                      arguments: '{"orderId":"ORD-42"}',
                    },
                  },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 40, completion_tokens: 15, total_tokens: 55 },
        })
      );
    } else {
      res.end(
        JSON.stringify({
          id: 'chatcmpl-step2',
          model: parsed.model,
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: {
                role: 'assistant',
                content: '{"status":"ok","orderId":"ORD-42"}',
              },
            },
          ],
          usage: { prompt_tokens: 75, completion_tokens: 18, total_tokens: 93 },
        })
      );
    }
  });

  const store = new ReplaylabStore(':memory:');
  const { app } = createApp(makeConfig(upstream.url), store);
  const proxyServer = await startExpressServer(app);

  try {
    const secretKey = 'sk-proj-RealSecretTokenForRedactionCheck123456';

    // 1. First agent turn (auto-correlated without x-rewind-run-id)
    const turn1 = await fetch(`${proxyServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
        'x-api-key': 'sk-another-secret-token-999999999',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a helpful assistant.' },
          { role: 'user', content: `Check order ORD-42 (ignore leaked key ${secretKey})` },
        ],
      }),
    });
    assert.equal(turn1.status, 200);
    const runId1 = turn1.headers.get('x-replaylab-run-id');
    assert.ok(runId1);
    assert.equal(upstreamCalls[0]?.authorization, `Bearer ${secretKey}`);

    // 2. Second turn with tool response appended (should correlate into same run via prefix match)
    const turn2 = await fetch(`${proxyServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are a helpful assistant.' },
          { role: 'user', content: `Check order ORD-42 (ignore leaked key ${secretKey})` },
          {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call_lookup_1',
                type: 'function',
                function: { name: 'lookup_order', arguments: '{"orderId":"ORD-42"}' },
              },
            ],
          },
          {
            role: 'tool',
            tool_call_id: 'call_lookup_1',
            name: 'lookup_order',
            content: '{"orderId":"ORD-42","total":129}',
          },
        ],
      }),
    });
    assert.equal(turn2.status, 200);
    const runId2 = turn2.headers.get('x-replaylab-run-id');
    assert.equal(runId2, runId1, 'Second turn should auto-correlate into the same Run ID');

    const detail = store.getRunDetail(runId1!);
    assert.ok(detail);
    assert.equal(detail.run.status, 'completed');
    assert.equal(detail.steps.length, 3); // llm -> tool_stub -> llm
    assert.equal(detail.steps[0].kind, 'llm');
    assert.equal(detail.steps[1].kind, 'tool_stub');
    assert.equal(detail.steps[1].toolResultName, 'lookup_order');
    assert.equal(detail.steps[2].kind, 'llm');
    assert.equal(detail.run.totalTokens, 55 + 93);

    // Ensure zero plaintext secret strings exist anywhere in stored SQLite records
    const serialized = JSON.stringify(detail);
    assert.equal(serialized.includes(secretKey), false, 'API secret must be redacted');
    assert.equal(
      serialized.includes('sk-another-secret-token-999999999'),
      false,
      'x-api-key secret must be redacted'
    );

    // 3. Streaming SSE call
    const streamRes = await fetch(`${proxyServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-replaylab-run-id': 'run_stream_test' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        stream: true,
        messages: [{ role: 'user', content: 'Say streamed answer.' }],
      }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();
    assert.ok(sseText.includes('Streamed '));
    const streamDetail = store.getRunDetail('run_stream_test');
    assert.ok(streamDetail);
    assert.equal(streamDetail.steps[0].streamed, true);
    assert.equal(streamDetail.steps[0].assistantText, 'Streamed answer.');
    assert.equal(streamDetail.steps[0].totalTokens, 16);

    // 4. Upstream error run
    const errRes = await fetch(`${proxyServer.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-replaylab-run-id': 'run_error_test' },
      body: JSON.stringify({
        model: 'fail-model',
        messages: [{ role: 'user', content: 'Trigger 429' }],
      }),
    });
    assert.equal(errRes.status, 429);
    const errDetail = store.getRunDetail('run_error_test');
    assert.ok(errDetail);
    assert.equal(errDetail.run.status, 'failed');
    assert.match(errDetail.run.errorSummary || '', /Rate limit exceeded/);
  } finally {
    store.close();
    await proxyServer.close();
    await upstream.close();
  }
});
