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

interface StreamAccumulator {
  assistantText: string;
  toolCallsMap: Map<number, ToolCall>;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  finishReason: string | null;
  streamError: string | null;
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

function accumulateSseChunk(line: string, acc: StreamAccumulator): void {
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
    const startedAt = Date.now();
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

    const explicitRunId = (
      req.header('x-replaylab-run-id') || req.header('x-rewind-run-id')
    )?.trim();
    const explicitRunName =
      req.header('x-replaylab-run-name') || req.header('x-rewind-run-name');
    const explicitStepIdx =
      req.header('x-replaylab-step-index') || req.header('x-rewind-step-index');

    let runId: string;
    let nextStepIndex = 0;

    if (explicitRunId) {
      const existing = store.getRunById(explicitRunId);
      if (existing) {
        runId = existing.id;
        nextStepIndex =
          explicitStepIdx !== undefined && !Number.isNaN(Number(explicitStepIdx))
            ? Number(explicitStepIdx)
            : store.getStepsForRun(existing.id).length;
      } else {
        const created = store.createRun({
          id: explicitRunId,
          name: deriveRunName(body.messages, explicitRunName),
          source: 'proxy',
          model: body.model,
        });
        runId = created.id;
      }
    } else {
      const continuation = store.findContinuationRun(body.messages);
      if (continuation) {
        runId = continuation.run.id;
        nextStepIndex = continuation.nextStepIndex;
        // Persist newly added tool replies between LLM calls as deterministic trace steps
        for (const toolMsg of continuation.newlyAddedToolMessages) {
          store.appendStep({
            runId,
            stepIndex: nextStepIndex,
            kind: 'tool_stub',
            model: body.model,
            statusCode: 200,
            latencyMs: 0,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            requestHeaders: {},
            requestBody: body,
            responseBody: null,
            assistantText: null,
            toolCalls: [],
            toolResultName: toolMsg.name || toolMsg.tool_call_id || 'tool',
            toolResultContent: toolMsg.content || '',
            errorMessage: null,
          });
          nextStepIndex += 1;
        }
      } else {
        const created = store.createRun({
          id: `run_${crypto.randomBytes(6).toString('hex')}`,
          name: deriveRunName(body.messages, explicitRunName),
          source: 'proxy',
          model: body.model,
        });
        runId = created.id;
      }
    }

    const upstreamBase = resolveUpstreamUrl(req, config);
    const forwardHeaders = buildForwardHeaders(req, config);
    const rawHeaders = req.headers as Record<string, string | string[] | undefined>;
    const isStreaming = Boolean(body.stream);

    try {
      const upstreamRes = await fetch(`${upstreamBase}/chat/completions`, {
        method: 'POST',
        headers: forwardHeaders,
        body: JSON.stringify(body),
      });

      if (isStreaming && upstreamRes.ok && upstreamRes.body) {
        res.status(upstreamRes.status);
        res.setHeader('Content-Type', upstreamRes.headers.get('content-type') || 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('x-replaylab-run-id', runId);

        const acc: StreamAccumulator = {
          assistantText: '',
          toolCallsMap: new Map(),
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          finishReason: null,
          streamError: null,
        };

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
              accumulateSseChunk(line, acc);
            }
          }
          if (lineBuffer.trim()) {
            accumulateSseChunk(lineBuffer, acc);
          }
        } catch (streamErr) {
          acc.streamError =
            streamErr instanceof Error ? streamErr.message : String(streamErr);
        } finally {
          if (!res.writableEnded) {
            res.end();
          }

          const latencyMs = Date.now() - startedAt;
          const toolCalls = Array.from(acc.toolCallsMap.values());
          const fallbackPrompt = approximateTokenCount(JSON.stringify(body.messages));
          const fallbackCompletion = approximateTokenCount(
            acc.assistantText + JSON.stringify(toolCalls)
          );
          const promptTokens = acc.promptTokens || fallbackPrompt;
          const completionTokens = acc.completionTokens || fallbackCompletion;
          const totalTokens = acc.totalTokens || promptTokens + completionTokens;

          const errMsg =
            acc.streamError || (clientAborted ? 'Client closed stream mid-response' : null);

          store.appendStep({
            runId,
            stepIndex: nextStepIndex,
            kind: errMsg ? 'error' : 'llm',
            model: body.model,
            statusCode: errMsg ? 499 : upstreamRes.status,
            latencyMs,
            promptTokens,
            completionTokens,
            totalTokens,
            requestHeaders: rawHeaders,
            requestBody: body,
            responseBody: {
              streamed: true,
              finish_reason: acc.finishReason,
              assistant_text: acc.assistantText,
              tool_calls: toolCalls,
            },
            assistantText: acc.assistantText || null,
            toolCalls,
            errorMessage: errMsg,
            streamed: true,
          });
        }
        return;
      }

      // Non-streaming or non-2xx upstream response
      const rawText = await upstreamRes.text();
      const latencyMs = Date.now() - startedAt;

      let parsedJson: Record<string, unknown> | null = null;
      let parseFailed = false;
      try {
        parsedJson = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parseFailed = true;
      }

      let assistantText: string | null = null;
      let toolCalls: ToolCall[] = [];
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;
      let errorMessage: string | null = null;

      if (!upstreamRes.ok) {
        const errObj = parsedJson?.error as Record<string, unknown> | undefined;
        errorMessage = errObj?.message
          ? String(errObj.message)
          : `Upstream HTTP ${upstreamRes.status}: ${rawText.slice(0, 240)}`;
      } else if (parseFailed || !parsedJson) {
        errorMessage = 'Upstream returned non-JSON payload for chat completion.';
      } else {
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
        promptTokens = Number(usage.prompt_tokens || 0);
        completionTokens = Number(usage.completion_tokens || 0);
        totalTokens = Number(usage.total_tokens || promptTokens + completionTokens);
      }

      store.appendStep({
        runId,
        stepIndex: nextStepIndex,
        kind: errorMessage ? 'error' : 'llm',
        model: body.model,
        statusCode: upstreamRes.status,
        latencyMs,
        promptTokens,
        completionTokens,
        totalTokens,
        requestHeaders: rawHeaders,
        requestBody: body,
        responseBody: parsedJson ?? { raw: rawText.slice(0, 2000) },
        assistantText,
        toolCalls,
        errorMessage,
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
      const latencyMs = Date.now() - startedAt;
      const message =
        networkErr instanceof Error ? networkErr.message : String(networkErr);

      store.appendStep({
        runId,
        stepIndex: nextStepIndex,
        kind: 'error',
        model: body.model,
        statusCode: 502,
        latencyMs,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        requestHeaders: rawHeaders,
        requestBody: body,
        responseBody: null,
        assistantText: null,
        toolCalls: [],
        errorMessage: `Upstream connection failed: ${message}`,
        streamed: false,
      });

      res.setHeader('x-replaylab-run-id', runId);
      res.status(502).json({
        error: {
          message: `Replaylab proxy error contacting upstream: ${message}`,
          type: 'replaylab_upstream_error',
        },
      });
    }
  });

  return router;
}
