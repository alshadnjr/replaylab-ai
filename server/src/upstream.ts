import type { ChatCompletionRequest, ChatMessage, ToolCall } from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import { extractResponsesOutput } from './responses.js';

export type UpstreamApi = 'chat' | 'responses';

const DEFAULT_TIMEOUT_MS = 120_000;

// Rebuilt for every request, so they are never copied from the recorded one.
// `stream_options` in particular is rejected by OpenAI unless streaming is on.
const REBUILT_FIELDS = new Set([
  'model',
  'messages',
  'input',
  'instructions',
  'tools',
  'stream',
  'stream_options',
]);

export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** Recorded `/v1/responses` requests keep their original `input` next to normalized messages. */
export function detectUpstreamApi(body: ChatCompletionRequest | undefined): UpstreamApi {
  return body?.input !== undefined ? 'responses' : 'chat';
}

/** Settings such as temperature, seed, and response_format that affect the answer. */
export function extractRequestParams(
  body: ChatCompletionRequest | undefined
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body ?? {}).filter(([k, v]) => !REBUILT_FIELDS.has(k) && v !== undefined)
  );
}

export function messagesToResponsesInput(messages: ChatMessage[]): Array<Record<string, unknown>> {
  const input: Array<Record<string, unknown>> = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      input.push({
        type: 'function_call_output',
        call_id: m.tool_call_id ?? '',
        output: m.content ?? '',
      });
      continue;
    }
    if (m.content) input.push({ role: m.role, content: m.content });
    for (const tc of m.tool_calls ?? []) {
      input.push({
        type: 'function_call',
        call_id: tc.id,
        name: tc.function.name,
        arguments: tc.function.arguments,
      });
    }
  }
  return input;
}

export function buildUpstreamBody(options: {
  api: UpstreamApi;
  model: string;
  messages: ChatMessage[];
  tools?: Array<Record<string, unknown>>;
  params?: Record<string, unknown>;
}): Record<string, unknown> {
  const { api, model, messages, tools, params } = options;
  return {
    ...params,
    model,
    ...(api === 'responses' ? { input: messagesToResponsesInput(messages) } : { messages }),
    ...(tools && tools.length > 0 ? { tools } : {}),
    stream: false,
  };
}

/**
 * Drops the server's own API key when a request picks a different upstream, so nobody
 * can have that key delivered to a host they control.
 */
export function scopeServerKey(
  config: ReplaylabConfig,
  upstreamOverride?: string
): ReplaylabConfig {
  if (
    !upstreamOverride ||
    normalizeBaseUrl(upstreamOverride) === normalizeBaseUrl(config.upstreamBaseUrl)
  ) {
    return config;
  }
  return { ...config, upstreamApiKey: '' };
}

export interface UpstreamTurn {
  requestHeaders: Record<string, string>;
  statusCode: number;
  latencyMs: number;
  responseBody: Record<string, unknown> | null;
  assistantText: string | null;
  toolCalls: ToolCall[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  errorMessage: string | null;
}

function parseChatOutput(parsed: Record<string, unknown>) {
  const choices = Array.isArray(parsed.choices)
    ? (parsed.choices as Array<Record<string, unknown>>)
    : [];
  const msg = (choices[0]?.message || {}) as Record<string, unknown>;
  const usage = (parsed.usage || {}) as Record<string, unknown>;
  const promptTokens = Number(usage.prompt_tokens || 0);
  const completionTokens = Number(usage.completion_tokens || 0);
  return {
    assistantText: typeof msg.content === 'string' ? msg.content : null,
    toolCalls: Array.isArray(msg.tool_calls) ? (msg.tool_calls as ToolCall[]) : [],
    promptTokens,
    completionTokens,
    totalTokens: Number(usage.total_tokens || promptTokens + completionTokens),
  };
}

/** Sends one non-streaming model turn and never throws: failures come back as errorMessage. */
export async function callUpstream(options: {
  baseUrl: string;
  api: UpstreamApi;
  apiKey?: string;
  body: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<UpstreamTurn> {
  const { baseUrl, api, apiKey, body, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const requestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) requestHeaders.Authorization = `Bearer ${apiKey}`;

  const turn: UpstreamTurn = {
    requestHeaders,
    statusCode: 502,
    latencyMs: 0,
    responseBody: null,
    assistantText: null,
    toolCalls: [],
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    errorMessage: null,
  };
  const startedAt = Date.now();
  try {
    const res = await fetch(
      `${normalizeBaseUrl(baseUrl)}${api === 'responses' ? '/responses' : '/chat/completions'}`,
      {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      }
    );
    turn.statusCode = res.status;
    const rawText = await res.text();
    try {
      turn.responseBody = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      turn.errorMessage = 'The model server returned a reply that is not JSON.';
    }
    if (!res.ok) {
      const errObj = turn.responseBody?.error as Record<string, unknown> | undefined;
      turn.errorMessage = errObj?.message
        ? String(errObj.message)
        : `Upstream HTTP ${res.status}: ${rawText.slice(0, 220)}`;
    } else if (turn.responseBody) {
      Object.assign(
        turn,
        api === 'responses'
          ? extractResponsesOutput(turn.responseBody)
          : parseChatOutput(turn.responseBody)
      );
    }
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'TimeoutError';
    turn.statusCode = timedOut ? 504 : 502;
    turn.errorMessage = timedOut
      ? `The model server did not answer within ${timeoutMs}ms`
      : `Replay upstream failed: ${err instanceof Error ? err.message : String(err)}`;
  }
  turn.latencyMs = Date.now() - startedAt;
  return turn;
}
