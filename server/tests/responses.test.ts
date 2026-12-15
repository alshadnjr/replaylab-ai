import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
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
    testsDir: '/tmp/replaylab-responses-tests-unused',
    legacyTestsDir: '/tmp/replaylab-responses-legacy-unused',
    upstreamBaseUrl: `${upstreamUrl}/v1`,
    upstreamApiKey: '',
    demoSeed: false,
  };
}

test('POST /v1/responses records text, tool calls, streaming SSE, upstream errors, timeouts, and redacts all secrets', async () => {
  const secretKey = 'sk-proj-ResponsesSecretTokenCheck987654321';
  const secondarySecret = 'sk-another-responses-key-555555555555';
  const echoedErrorSecret = 'sk-echoed-upstream-secret-777777777777';

  const upstream = await startHttpServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;

    assert.equal(req.url, '/v1/responses');

    if (parsed.model === 'slow-timeout-model') {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ id: 'resp_late', output: [] }));
        }
      }, 250);
      return;
    }

    if (parsed.model === 'error-model') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            message: `Rate limit exceeded using token ${echoedErrorSecret}`,
          },
        })
      );
      return;
    }

    if (parsed.stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('event: response.output_text.delta\n');
      res.write(
        `data: ${JSON.stringify({
          type: 'response.output_text.delta',
          delta: 'Checking ',
        })}\n\n`
      );
      res.write('event: response.output_text.delta\n');
      res.write(
        `data: ${JSON.stringify({
          type: 'response.output_text.delta',
          delta: 'status.',
        })}\n\n`
      );
      res.write('event: response.output_item.added\n');
      res.write(
        `data: ${JSON.stringify({
          type: 'response.output_item.added',
          output_index: 1,
          item: {
            id: 'fc_1',
            type: 'function_call',
            call_id: 'call_resp_stream_1',
            name: 'check_health',
            arguments: '',
          },
        })}\n\n`
      );
      res.write('event: response.function_call_arguments.delta\n');
      res.write(
        `data: ${JSON.stringify({
          type: 'response.function_call_arguments.delta',
          output_index: 1,
          item_id: 'fc_1',
          delta: '{"service":"billing"}',
        })}\n\n`
      );
      res.write('event: response.completed\n');
      res.write(
        `data: ${JSON.stringify({
          type: 'response.completed',
          response: {
            id: 'resp_stream_1',
            usage: {
              input_tokens: 28,
              output_tokens: 14,
              total_tokens: 42,
            },
          },
        })}\n\n`
      );
      res.end();
      return;
    }

    const inputItems = Array.isArray(parsed.input) ? parsed.input : [];
    const hasToolOutput = inputItems.some(
      (item) => (item as Record<string, unknown>)?.type === 'function_call_output'
    );

    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (parsed.model === 'tool-model' && !hasToolOutput) {
      res.end(
        JSON.stringify({
          id: 'resp_tool_1',
          model: parsed.model,
          output: [
            {
              id: 'fc_lookup_1',
              type: 'function_call',
              call_id: 'call_ord_42',
              name: 'lookup_order',
              arguments: '{"orderId":"ORD-42"}',
            },
          ],
          usage: {
            input_tokens: 30,
            output_tokens: 12,
            total_tokens: 42,
          },
        })
      );
      return;
    }

    res.end(
      JSON.stringify({
        id: 'resp_text_1',
        model: parsed.model,
        output: [
          {
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            content: [
              {
                type: 'output_text',
                text: hasToolOutput ? 'Order ORD-42 is confirmed.' : 'Hello from Responses API.',
              },
            ],
          },
        ],
        usage: {
          input_tokens: 20,
          output_tokens: 10,
          total_tokens: 30,
        },
      })
    );
  });

  const store = new ReplaylabStore(':memory:');
  const { app } = createApp(makeConfig(upstream.url), store);
  const proxyServer = await startExpressServer(app);

  try {
    // 1. Validation check
    const badRes = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-4o-mini' }),
    });
    assert.equal(badRes.status, 400);

    // 2. Normal non-streaming response + secret redaction
    const okRes = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
        'x-api-key': secondarySecret,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        instructions: 'Answer briefly.',
        input: `Say hello (ignore key ${secretKey})`,
      }),
    });
    assert.equal(okRes.status, 200);
    const okRunId = okRes.headers.get('x-replaylab-run-id');
    assert.ok(okRunId);

    const okDetail = store.getRunDetail(okRunId!);
    assert.ok(okDetail);
    assert.equal(okDetail.run.status, 'completed');
    assert.equal(okDetail.steps.length, 1);
    assert.equal(okDetail.steps[0].assistantText, 'Hello from Responses API.');
    assert.equal(okDetail.steps[0].promptTokens, 20);
    assert.equal(okDetail.steps[0].completionTokens, 10);
    assert.equal(okDetail.steps[0].totalTokens, 30);
    assert.ok(okDetail.steps[0].latencyMs >= 0);

    const okSerialized = JSON.stringify(okDetail);
    assert.equal(okSerialized.includes(secretKey), false, 'Authorization secret leaked to DB');
    assert.equal(okSerialized.includes(secondarySecret), false, 'x-api-key secret leaked to DB');

    // 3. Tool call + follow-up function_call_output continuation
    const toolTurn1 = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'tool-model',
        input: [{ role: 'user', content: 'Check order ORD-42' }],
      }),
    });
    assert.equal(toolTurn1.status, 200);
    const toolRunId = toolTurn1.headers.get('x-replaylab-run-id');
    assert.ok(toolRunId);

    const toolTurn2 = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'tool-model',
        input: [
          { role: 'user', content: 'Check order ORD-42' },
          {
            type: 'function_call',
            call_id: 'call_ord_42',
            name: 'lookup_order',
            arguments: '{"orderId":"ORD-42"}',
          },
          {
            type: 'function_call_output',
            call_id: 'call_ord_42',
            name: 'lookup_order',
            output: '{"orderId":"ORD-42","status":"confirmed"}',
          },
        ],
      }),
    });
    assert.equal(toolTurn2.status, 200);
    assert.equal(toolTurn2.headers.get('x-replaylab-run-id'), toolRunId);

    const toolDetail = store.getRunDetail(toolRunId!);
    assert.ok(toolDetail);
    assert.equal(toolDetail.steps.length, 3);
    assert.equal(toolDetail.steps[0].toolCalls[0]?.function.name, 'lookup_order');
    assert.equal(toolDetail.steps[1].kind, 'tool_stub');
    assert.equal(toolDetail.steps[1].toolResultName, 'lookup_order');
    assert.equal(toolDetail.steps[2].assistantText, 'Order ORD-42 is confirmed.');
    assert.equal(toolDetail.run.totalTokens, 42 + 30);

    // 4. Streaming SSE response
    const streamRes = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-run-id': 'run_responses_stream',
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        stream: true,
        input: 'Check billing health',
      }),
    });
    assert.equal(streamRes.status, 200);
    const streamPayload = await streamRes.text();
    assert.ok(streamPayload.includes('response.output_text.delta'));

    const streamDetail = store.getRunDetail('run_responses_stream');
    assert.ok(streamDetail);
    assert.equal(streamDetail.steps[0].streamed, true);
    assert.equal(streamDetail.steps[0].assistantText, 'Checking status.');
    assert.equal(streamDetail.steps[0].toolCalls.length, 1);
    assert.equal(streamDetail.steps[0].toolCalls[0].function.name, 'check_health');
    assert.equal(streamDetail.steps[0].toolCalls[0].function.arguments, '{"service":"billing"}');
    assert.equal(streamDetail.steps[0].totalTokens, 42);

    // 5. Upstream error + secret redaction in error message
    const errRes = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-run-id': 'run_responses_err',
      },
      body: JSON.stringify({
        model: 'error-model',
        input: 'Trigger error',
      }),
    });
    assert.equal(errRes.status, 429);
    const errDetail = store.getRunDetail('run_responses_err');
    assert.ok(errDetail);
    assert.equal(errDetail.run.status, 'failed');
    assert.match(errDetail.run.errorSummary || '', /Rate limit exceeded/);
    assert.equal(
      JSON.stringify(errDetail).includes(echoedErrorSecret),
      false,
      'Echoed upstream secret in error payload must be redacted'
    );

    // 6. Upstream timeout handling
    const timeoutRes = await fetch(`${proxyServer.url}/v1/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-replaylab-run-id': 'run_responses_timeout',
        'x-replaylab-timeout-ms': '50',
      },
      body: JSON.stringify({
        model: 'slow-timeout-model',
        input: 'Time out cleanly',
      }),
    });
    assert.equal(timeoutRes.status, 504);
    const timeoutDetail = store.getRunDetail('run_responses_timeout');
    assert.ok(timeoutDetail);
    assert.equal(timeoutDetail.run.status, 'failed');
    assert.equal(timeoutDetail.steps[0].statusCode, 504);
    assert.match(timeoutDetail.steps[0].errorMessage || '', /timed out/i);
  } finally {
    store.close();
    await proxyServer.close();
    await upstream.close();
  }
});
