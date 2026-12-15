import crypto from 'node:crypto';
import type { Request, Response, Router } from 'express';
import express from 'express';
import type {
  ChatCompletionRequest,
  ChatMessage,
  ToolCall,
} from '@replaylab-ai/shared';
import { approximateTokenCount } from './pricing.js';
import type { ReplaylabConfig } from './config.js';
import type { ReplaylabStore } from './db.js';
import {
  accumulateResponsesSseLine,
  createResponsesStreamAccumulator,
  extractResponsesOutput,
  normalizeResponsesInputToMessages,
  type ResponsesRequestBody,
} from './responses.js';

const DEFAULT_UPSTREAM_TIMEOUT_MS = 120_000;

interface StreamAccumulator {
  assistantText: string;
  toolCallsMap: Map<number, ToolCall>;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  finishReason: string | null;
  streamError: string | null;
}

interface ParsedStepOutcome {
  assistantText: string | null;
  toolCalls: ToolCall[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  errorMessage: string | null;
}

function deriveRunName(messages: ChatMessage[], explicitName?: string): string {
  if (explicitName && explicitName.trim()) {
    return explicitName.trim().slice(0, 80);
  }
  const userMsg = messages.find((m) => m.role === 'user' && typeof m.content === 'string');
  if (userMsg?.content) {
    const clean = userMsg.content.trim().replace(/\s+/g, ' ');
    return clean.length > 56 ? `${clean.slice(0, 53)}...` : clean;
  }
  return 'Agent Session';
}

function resolveUpstreamUrl(req: Request, config: ReplaylabConfig): string {
  const override = req.header('x-replaylab-upstream-url') || req.header('x-rewind-upstream-url');
  if (override && /^https?:\/\//i.test(override.trim())) {
    return override.trim().replace(/\/+$/, '');
  }
  return config.upstreamBaseUrl;
}

function resolveTimeoutMs(req: Request): number {
  const raw =
    req.header('x-replaylab-timeout-ms') ||
    req.header('x-rewind-timeout-ms') ||
    process.env.REPLAYLAB_UPSTREAM_TIMEOUT_MS;
  if (!raw) return DEFAULT_UPSTREAM_TIMEOUT_MS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_UPSTREAM_TIMEOUT_MS;
  return Math.max(20, Math.min(300_000, Math.round(parsed)));
}

function buildForwardHeaders(req: Request, config: ReplaylabConfig): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const authHeader = req.header('authorization');
  if (authHeader) {
    headers.Authorization = authHeader;
  } else if (config.upstreamApiKey) {
    headers.Authorization = `Bearer ${config.upstreamApiKey}`;
  }

  const orgHeader = req.header('openai-organization');
  if (orgHeader) headers['OpenAI-Organization'] = orgHeader;
  const projectHeader = req.header('openai-project');
  if (projectHeader) headers['OpenAI-Project'] = projectHeader;
  const apiKeyHeader = req.header('x-api-key');
  if (apiKeyHeader) headers['x-api-key'] = apiKeyHeader;

  return headers;
}

function resolveOrCreateProxyRun(
  store: ReplaylabStore,
  req: Request,
  messages: ChatMessage[],
  model: string,
  storedRequestBody: ChatCompletionRequest
): { runId: string; nextStepIndex: number } {
  const explicitRunId = (
    req.header('x-replaylab-run-id') || req.header('x-rewind-run-id')
  )?.trim();
  const explicitRunName =
    req.header('x-replaylab-run-name') || req.header('x-rewind-run-name');
  const explicitStepIdx =
    req.header('x-replaylab-step-index') || req.header('x-rewind-step-index');

  if (explicitRunId) {
    const existing = store.getRunById(explicitRunId);
    if (existing) {
      const nextStepIndex =
        explicitStepIdx !== undefined && !Number.isNaN(Number(explicitStepIdx))
          ? Number(explicitStepIdx)
          : store.getStepsForRun(existing.id).length;
      return { runId: existing.id, nextStepIndex };
    }
    const created = store.createRun({
      id: explicitRunId,
      name: deriveRunName(messages, explicitRunName),
      source: 'proxy',
      model,
    });
    return { runId: created.id, nextStepIndex: 0 };
  }

  const continuation = store.findContinuationRun(messages);
  if (continuation) {
    let nextStepIndex = continuation.nextStepIndex;
    // Persist newly added tool replies between LLM calls as deterministic trace steps
    for (const toolMsg of continuation.newlyAddedToolMessages) {
      store.appendStep({
        runId: continuation.run.id,
        stepIndex: nextStepIndex,
        kind: 'tool_stub',
        model,
        statusCode: 200,
        latencyMs: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        requestHeaders: {},
        requestBody: storedRequestBody,
        responseBody: null,
        assistantText: null,
        toolCalls: [],
        toolResultName: toolMsg.name || toolMsg.tool_call_id || 'tool',
        toolResultContent: toolMsg.content || '',
        errorMessage: null,
      });
      nextStepIndex += 1;
    }
    return { runId: continuation.run.id, nextStepIndex };
  }

  const created = store.createRun({
    id: `run_${crypto.randomBytes(6).toString('hex')}`,
    name: deriveRunName(messages, explicitRunName),
    source: 'proxy',
    model,
  });
  return { runId: created.id, nextStepIndex: 0 };
}

function accumulateChatSseLine(line: string, acc: StreamAccumulator): void {
  const trimmed = line.trim();
  if (!trimmed.startsWith('data:')) return;
  const payload = trimmed.slice(5).trim();
  if (!payload || payload === '[DONE]') return;

  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    if (parsed.error && typeof parsed.error === 'object') {
      const errObj = parsed.error as Record<string, unknown>;
      acc.streamError = String(errObj.message || 'Upstream stream error');
      return;
    }

    const choices = Array.isArray(parsed.choices)
      ? (parsed.choices as Array<Record<string, unknown>>)
      : [];
    const first = choices[0];
    if (first) {
      if (first.finish_reason) {
        acc.finishReason = String(first.finish_reason);
      }
      const delta = (first.delta || {}) as Record<string, unknown>;
      if (typeof delta.content === 'string') {
        acc.assistantText += delta.content;
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tcRaw of delta.tool_calls as Array<Record<string, unknown>>) {
          const idx = typeof tcRaw.index === 'number' ? tcRaw.index : 0;
          const existing = acc.toolCallsMap.get(idx) || {
            id: `call_${idx}`,
            type: 'function' as const,
            function: { name: '', arguments: '' },
          };
          if (typeof tcRaw.id === 'string' && tcRaw.id) {
            existing.id = tcRaw.id;
          }
          const fn = tcRaw.function as Record<string, unknown> | undefined;
          if (fn) {
            if (typeof fn.name === 'string') existing.function.name += fn.name;
            if (typeof fn.arguments === 'string') {
              existing.function.arguments += fn.arguments;
            }
          }
          acc.toolCallsMap.set(idx, existing);
        }
      }
    }

    if (parsed.usage && typeof parsed.usage === 'object') {
      const usage = parsed.usage as Record<string, unknown>;
      acc.promptTokens = Number(usage.prompt_tokens || 0);
      acc.completionTokens = Number(usage.completion_tokens || 0);
      acc.totalTokens = Number(
        usage.total_tokens || acc.promptTokens + acc.completionTokens
      );
    }
  } catch {
    // Partial SSE JSON fragments across chunk boundaries are buffered separately
  }
}

function parseChatJsonOutcome(parsedJson: Record<string, unknown>): ParsedStepOutcome {
  let assistantText: string | null = null;
  let toolCalls: ToolCall[] = [];
  const choices = Array.isArray(parsedJson.choices)
    ? (parsedJson.choices as Array<Record<string, unknown>>)
    : [];
  const msg = (choices[0]?.message || {}) as Record<string, unknown>;
  if (typeof msg.content === 'string') {
    assistantText = msg.content;
  }
  if (Array.isArray(msg.tool_calls)) {
    toolCalls = msg.tool_calls as ToolCall[];
  }
  const usage = (parsedJson.usage || {}) as Record<string, unknown>;
  const promptTokens = Number(usage.prompt_tokens || 0);
  const completionTokens = Number(usage.completion_tokens || 0);
  const totalTokens = Number(usage.total_tokens || promptTokens + completionTokens);
  return {
    assistantText,
    toolCalls,
    promptTokens,
    completionTokens,
    totalTokens,
    errorMessage: null,
  };
}

async function handleProxyForward(options: {
  req: Request;
  res: Response;
  store: ReplaylabStore;
  config: ReplaylabConfig;
  endpointPath: '/chat/completions' | '/responses';
  upstreamPayload: Record<string, unknown>;
  storedRequestBody: ChatCompletionRequest;
  messages: ChatMessage[];
  model: string;
  isStreaming: boolean;
  parseJsonOutcome: (parsedJson: Record<string, unknown>) => ParsedStepOutcome;
  nonJsonErrorMessage: string;
  streamAdapter: {
    processLine: (line: string) => void;
    finalize: () => {
      assistantText: string;
      toolCalls: ToolCall[];
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      streamError: string | null;
      responseBody: Record<string, unknown>;
    };
  };
}): Promise<void> {
  const {
    req,
    res,
    store,
    config,
    endpointPath,
    upstreamPayload,
    storedRequestBody,
    messages,
    model,
    isStreaming,
    parseJsonOutcome,
    nonJsonErrorMessage,
    streamAdapter,
  } = options;

  const startedAt = Date.now();
  const { runId, nextStepIndex } = resolveOrCreateProxyRun(
    store,
    req,
    messages,
    model,
    storedRequestBody
  );

  const upstreamBase = resolveUpstreamUrl(req, config);
  const forwardHeaders = buildForwardHeaders(req, config);
  const rawHeaders = req.headers as Record<string, string | string[] | undefined>;
  const timeoutMs = resolveTimeoutMs(req);

  const controller = new AbortController();
  let timedOut = false;
  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Upstream request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  try {
    const upstreamRes = await fetch(`${upstreamBase}${endpointPath}`, {
      method: 'POST',
      headers: forwardHeaders,
      body: JSON.stringify(upstreamPayload),
      signal: controller.signal,
    });

    if (isStreaming && upstreamRes.ok && upstreamRes.body) {
      res.status(upstreamRes.status);
      res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('x-replaylab-run-id', runId);

      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder();
      let lineBuffer = '';
      let clientAborted = false;

      res.on('close', () => {
        if (!res.writableEnded) {
          clientAborted = true;
          reader.cancel().catch(() => {});
        }
      });

      let streamFailure: string | null = null;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!res.writableEnded) {
            res.write(value);
          }
          lineBuffer += decoder.decode(value, { stream: true });
          const lines = lineBuffer.split('\n');
          lineBuffer = lines.pop() ?? '';
          for (const line of lines) {
            streamAdapter.processLine(line);
          }
        }
        if (lineBuffer.trim()) {
          streamAdapter.processLine(lineBuffer);
        }
      } catch (streamErr) {
        streamFailure = timedOut
          ? `Upstream stream timed out after ${timeoutMs}ms`
          : streamErr instanceof Error
            ? streamErr.message
            : String(streamErr);
      } finally {
        clearTimeout(timeoutHandle);
        if (!res.writableEnded) {
          res.end();
        }

        const latencyMs = Date.now() - startedAt;
        const result = streamAdapter.finalize();
        const fallbackPrompt = approximateTokenCount(JSON.stringify(messages));
        const fallbackCompletion = approximateTokenCount(
          result.assistantText + JSON.stringify(result.toolCalls)
        );
        const promptTokens = result.promptTokens || fallbackPrompt;
        const completionTokens = result.completionTokens || fallbackCompletion;
        const totalTokens = result.totalTokens || promptTokens + completionTokens;

        const errMsg =
          streamFailure ||
          result.streamError ||
          (clientAborted ? 'Client closed stream mid-response' : null);

        store.appendStep({
          runId,
          stepIndex: nextStepIndex,
          kind: errMsg ? 'error' : 'llm',
          model,
          statusCode: timedOut ? 504 : errMsg ? 499 : upstreamRes.status,
          latencyMs,
          promptTokens,
          completionTokens,
          totalTokens,
          requestHeaders: rawHeaders,
          requestBody: storedRequestBody,
          responseBody: result.responseBody,
          assistantText: result.assistantText || null,
          toolCalls: result.toolCalls,
          errorMessage: errMsg,
          streamed: true,
        });
      }
      return;
    }

    const rawText = await upstreamRes.text();
    clearTimeout(timeoutHandle);
    const latencyMs = Date.now() - startedAt;

    let parsedJson: Record<string, unknown> | null = null;
    let parseFailed = false;
    try {
      parsedJson = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parseFailed = true;
    }

    let outcome: ParsedStepOutcome = {
      assistantText: null,
      toolCalls: [],
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      errorMessage: null,
    };

    if (!upstreamRes.ok) {
      const errObj = parsedJson?.error as Record<string, unknown> | undefined;
      outcome.errorMessage = errObj?.message
        ? String(errObj.message)
        : `Upstream HTTP ${upstreamRes.status}: ${rawText.slice(0, 240)}`;
    } else if (parseFailed || !parsedJson) {
      outcome.errorMessage = nonJsonErrorMessage;
    } else {
      outcome = parseJsonOutcome(parsedJson);
    }

    store.appendStep({
      runId,
      stepIndex: nextStepIndex,
      kind: outcome.errorMessage ? 'error' : 'llm',
      model,
      statusCode: upstreamRes.status,
      latencyMs,
      promptTokens: outcome.promptTokens,
      completionTokens: outcome.completionTokens,
      totalTokens: outcome.totalTokens,
      requestHeaders: rawHeaders,
      requestBody: storedRequestBody,
      responseBody: parsedJson ?? { raw: rawText.slice(0, 2000) },
      assistantText: outcome.assistantText,
      toolCalls: outcome.toolCalls,
      errorMessage: outcome.errorMessage,
      streamed: false,
    });

    res.setHeader('x-replaylab-run-id', runId);
    res.status(upstreamRes.status);
    if (parsedJson) {
      res.json(parsedJson);
    } else {
      res.send(rawText);
    }
  } catch (networkErr) {
    clearTimeout(timeoutHandle);
    const latencyMs = Date.now() - startedAt;
    const statusCode = timedOut ? 504 : 502;
    const detailMsg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    const errorMessage = timedOut
      ? `Upstream request timed out after ${timeoutMs}ms`
      : `Upstream connection failed: ${detailMsg}`;

    store.appendStep({
      runId,
      stepIndex: nextStepIndex,
      kind: 'error',
      model,
      statusCode,
      latencyMs,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      requestHeaders: rawHeaders,
      requestBody: storedRequestBody,
      responseBody: null,
      assistantText: null,
      toolCalls: [],
      errorMessage,
      streamed: false,
    });

    res.setHeader('x-replaylab-run-id', runId);
    res.status(statusCode).json({
      error: {
        message: timedOut
          ? `Replaylab proxy timed out contacting upstream (${timeoutMs}ms)`
          : `Replaylab proxy error contacting upstream: ${detailMsg}`,
        type: timedOut ? 'replaylab_timeout_error' : 'replaylab_upstream_error',
      },
    });
  }
}

export function createProxyRouter(store: ReplaylabStore, config: ReplaylabConfig): Router {
  const router = express.Router();

  router.get('/models', async (req: Request, res: Response) => {
    const upstreamBase = resolveUpstreamUrl(req, config);
    const headers = buildForwardHeaders(req, config);
    if (!headers.Authorization && !headers['x-api-key']) {
      res.json({
        object: 'list',
        data: [
          { id: 'gpt-4o-mini', object: 'model', owned_by: 'replaylab-fallback' },
          { id: 'gpt-4o', object: 'model', owned_by: 'replaylab-fallback' },
          { id: 'gpt-4.1-mini', object: 'model', owned_by: 'replaylab-fallback' },
          { id: 'o4-mini', object: 'model', owned_by: 'replaylab-fallback' },
        ],
      });
      return;
    }

    try {
      const upstream = await fetch(`${upstreamBase}/models`, { headers });
      const text = await upstream.text();
      res.status(upstream.status);
      try {
        res.json(JSON.parse(text));
      } catch {
        res.send(text);
      }
    } catch (err) {
      res.status(502).json({
        error: {
          message: `Replaylab proxy failed to reach upstream /models: ${
            err instanceof Error ? err.message : String(err)
          }`,
          type: 'replaylab_proxy_error',
        },
      });
    }
  });

  router.post('/chat/completions', async (req: Request, res: Response) => {
    const body = req.body as ChatCompletionRequest | undefined;
    if (!body || !Array.isArray(body.messages) || typeof body.model !== 'string') {
      res.status(400).json({
        error: {
          message: 'Invalid OpenAI chat completion request: expected "model" and "messages[]".',
          type: 'invalid_request_error',
        },
      });
      return;
    }

    const acc: StreamAccumulator = {
      assistantText: '',
      toolCallsMap: new Map(),
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      finishReason: null,
      streamError: null,
    };

    await handleProxyForward({
      req,
      res,
      store,
      config,
      endpointPath: '/chat/completions',
      upstreamPayload: body,
      storedRequestBody: body,
      messages: body.messages,
      model: body.model,
      isStreaming: Boolean(body.stream),
      parseJsonOutcome: parseChatJsonOutcome,
      nonJsonErrorMessage: 'Upstream returned non-JSON payload for chat completion.',
      streamAdapter: {
        processLine: (line) => accumulateChatSseLine(line, acc),
        finalize: () => {
          const toolCalls = Array.from(acc.toolCallsMap.values());
          return {
            assistantText: acc.assistantText,
            toolCalls,
            promptTokens: acc.promptTokens,
            completionTokens: acc.completionTokens,
            totalTokens: acc.totalTokens,
            streamError: acc.streamError,
            responseBody: {
              streamed: true,
              finish_reason: acc.finishReason,
              assistant_text: acc.assistantText,
              tool_calls: toolCalls,
            },
          };
        },
      },
    });
  });

  router.post('/responses', async (req: Request, res: Response) => {
    const body = req.body as ResponsesRequestBody | undefined;
    if (
      !body ||
      typeof body.model !== 'string' ||
      (typeof body.input !== 'string' && !Array.isArray(body.input))
    ) {
      res.status(400).json({
        error: {
          message: 'Invalid OpenAI responses request: expected "model" and "input".',
          type: 'invalid_request_error',
        },
      });
      return;
    }

    const normalizedMessages = normalizeResponsesInputToMessages(body);
    const storedRequestBody: ChatCompletionRequest = {
      ...body,
      model: body.model,
      messages: normalizedMessages,
    };
    const acc = createResponsesStreamAccumulator();

    await handleProxyForward({
      req,
      res,
      store,
      config,
      endpointPath: '/responses',
      upstreamPayload: body,
      storedRequestBody,
      messages: normalizedMessages,
      model: body.model,
      isStreaming: Boolean(body.stream),
      parseJsonOutcome: (parsedJson) => ({
        ...extractResponsesOutput(parsedJson),
        errorMessage: null,
      }),
      nonJsonErrorMessage: 'Upstream returned non-JSON payload for responses API.',
      streamAdapter: {
        processLine: (line) => accumulateResponsesSseLine(line, acc),
        finalize: () => {
          const toolCalls = Array.from(acc.toolCallsByKey.values());
          return {
            assistantText: acc.assistantText,
            toolCalls,
            promptTokens: acc.promptTokens,
            completionTokens: acc.completionTokens,
            totalTokens: acc.totalTokens,
            streamError: acc.streamError,
            responseBody: {
              streamed: true,
              api: 'responses',
              output_text: acc.assistantText,
              tool_calls: toolCalls,
            },
          };
        },
      },
    });
  });

  return router;
}
