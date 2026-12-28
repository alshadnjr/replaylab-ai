import type { Express } from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ChatMessage } from '@replaylab-ai/shared';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';
import { ReplaylabStore, type InsertStepInput } from '../src/db.js';

export interface RunningServer {
  url: string;
  close: () => Promise<void>;
}

export async function listen(app: Express | http.RequestListener): Promise<RunningServer> {
  const server = http.createServer(app as http.RequestListener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function testConfig(overrides: Partial<ReplaylabConfig> = {}): ReplaylabConfig {
  return {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '',
    legacyTestsDir: '',
    upstreamBaseUrl: 'http://127.0.0.1:1/v1',
    upstreamApiKey: '',
    demoSeed: false,
    ...overrides,
  };
}

export interface CapturedCall {
  path: string;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

/** A stand-in for OpenAI that records what it receives. */
export async function startFakeModel(
  reply: (call: CapturedCall, index: number) => { status?: number; body: unknown }
): Promise<RunningServer & { calls: CapturedCall[] }> {
  const calls: CapturedCall[] = [];
  const server = await listen(async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.from(c));
    const call = {
      path: req.url ?? '',
      authorization: req.headers.authorization,
      body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>,
    };
    calls.push(call);
    const { status = 200, body } = reply(call, calls.length - 1);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  return { ...server, calls };
}

export function chatReply(content: string | null, toolCalls?: unknown[]): unknown {
  return {
    choices: [
      { message: { role: 'assistant', content, ...(toolCalls ? { tool_calls: toolCalls } : {}) } },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

export async function startReplaylab(overrides: Partial<ReplaylabConfig> = {}) {
  const store = new ReplaylabStore(':memory:');
  const server = await listen(createApp(testConfig(overrides), store).app);
  return {
    store,
    url: server.url,
    close: async () => {
      await server.close();
      store.close();
    },
  };
}

export function postJson(url: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

export function llmStep(
  runId: string,
  messages: ChatMessage[],
  overrides: Partial<InsertStepInput> = {}
): InsertStepInput {
  return {
    runId,
    kind: 'llm',
    model: 'gpt-4o-mini',
    statusCode: 200,
    latencyMs: 10,
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    requestHeaders: {},
    requestBody: { model: 'gpt-4o-mini', messages },
    responseBody: null,
    assistantText: null,
    toolCalls: [],
    ...overrides,
  };
}
