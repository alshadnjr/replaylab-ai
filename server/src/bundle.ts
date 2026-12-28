import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  MAX_REPLAYLAB_BUNDLE_BYTES,
  REPLAYLAB_BUNDLE_FORMAT,
  REPLAYLAB_BUNDLE_VERSION,
  redactHeaders,
  redactPayload,
  redactString,
  type AgentStep,
  type ChatCompletionRequest,
  type ReplaylabBundle,
  type RunDetail,
} from '@replaylab-ai/shared';
import type { ReplaylabStore } from './db.js';

export class BundleValidationError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'BundleValidationError';
    this.statusCode = statusCode;
  }
}

const DISALLOWED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripPrototypePollution(value: unknown, depth = 0): unknown {
  if (depth > 20) {
    throw new BundleValidationError('Bundle JSON nesting depth exceeds safe limit', 400);
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripPrototypePollution(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DISALLOWED_KEYS.has(k)) continue;
      if (v !== undefined) {
        out[k] = stripPrototypePollution(v, depth + 1);
      }
    }
    return out;
  }
  throw new BundleValidationError('Unsupported value type in bundle', 400);
}

const BundleToolFunctionSchema = z
  .object({
    name: z.string().max(200),
    arguments: z.string().max(200_000),
  })
  .strict();

const BundleToolCallSchema = z
  .object({
    id: z.string().min(1).max(200),
    type: z.literal('function'),
    function: BundleToolFunctionSchema,
  })
  .strict();

const BundleMessageSchema = z
  .object({
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string().max(500_000).nullable(),
    name: z.string().max(200).optional(),
    tool_call_id: z.string().max(200).optional(),
    tool_calls: z.array(BundleToolCallSchema).max(64).optional(),
  })
  .strict();

const BundleRequestBodySchema = z
  .object({
    model: z.string().min(1).max(200),
    messages: z.array(BundleMessageSchema).max(250),
    tools: z.array(z.record(z.string(), z.unknown())).max(100).optional(),
    tool_choice: z.union([z.string(), z.record(z.string(), z.unknown())]).optional(),
    temperature: z.number().min(0).max(2).optional(),
    max_tokens: z.number().int().min(1).max(1_000_000).optional(),
    max_output_tokens: z.number().int().min(1).max(1_000_000).optional(),
    stream: z.boolean().optional(),
    response_format: z.record(z.string(), z.unknown()).optional(),
    input: z
      .union([z.string().max(500_000), z.array(z.record(z.string(), z.unknown())).max(250)])
      .optional(),
    instructions: z.string().max(200_000).optional(),
    previous_response_id: z.string().max(200).optional(),
    top_p: z.number().min(0).max(1).optional(),
    n: z.number().int().min(1).max(16).optional(),
    stop: z.union([z.string(), z.array(z.string())]).optional(),
    metadata: z.record(z.string(), z.string()).optional(),
  })
  // Providers add request settings all the time (seed, stream_options, reasoning), so
  // unknown ones are kept. They are only ever stored and displayed as data.
  .catchall(z.unknown());

const BundleRunSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().min(1).max(240),
    source: z.enum(['proxy', 'replay', 'demo', 'imported']),
    status: z.enum(['running', 'completed', 'failed']),
    model: z.string().min(1).max(200),
    stepCount: z.number().int().min(0).max(500),
    totalTokens: z.number().int().min(0),
    totalLatencyMs: z.number().int().min(0),
    estimatedCostUsd: z.number().min(0),
    parentRunId: z.string().max(128).nullable(),
    forkedFromStepIndex: z.number().int().min(0).nullable(),
    errorSummary: z.string().max(2000).nullable(),
    tags: z.array(z.string().max(80)).max(32),
    createdAt: z.string().min(1).max(64),
    updatedAt: z.string().min(1).max(64),
  })
  .strict();

const BundleStepSchema = z
  .object({
    id: z.string().min(1).max(128),
    runId: z.string().min(1).max(128),
    stepIndex: z.number().int().min(0).max(500),
    kind: z.enum(['llm', 'tool_stub', 'error']),
    model: z.string().min(1).max(200),
    statusCode: z.number().int().min(0).max(999),
    latencyMs: z.number().int().min(0),
    promptTokens: z.number().int().min(0),
    completionTokens: z.number().int().min(0),
    totalTokens: z.number().int().min(0),
    requestHeaders: z.record(z.string(), z.string().max(16_384)),
    requestBody: BundleRequestBodySchema,
    responseBody: z.record(z.string(), z.unknown()).nullable(),
    assistantText: z.string().max(500_000).nullable(),
    toolCalls: z.array(BundleToolCallSchema).max(64),
    toolResultName: z.string().max(200).nullable(),
    toolResultContent: z.string().max(500_000).nullable(),
    errorMessage: z.string().max(4000).nullable(),
    streamed: z.boolean(),
    createdAt: z.string().min(1).max(64),
  })
  .strict();

const BundleEnvelopeSchema = z
  .object({
    format: z.literal(REPLAYLAB_BUNDLE_FORMAT),
    version: z.literal(REPLAYLAB_BUNDLE_VERSION),
    exportedAt: z.string().min(1).max(64),
    sourceApp: z.enum(['replaylab-ai', 'rewind']),
    run: BundleRunSchema,
    steps: z.array(BundleStepSchema).min(1).max(200),
  })
  .strict();

function redactStep(step: AgentStep): AgentStep {
  return {
    ...step,
    requestHeaders: redactHeaders(step.requestHeaders),
    requestBody: redactPayload(step.requestBody) as ChatCompletionRequest,
    responseBody: step.responseBody ? redactPayload(step.responseBody) : null,
    assistantText: step.assistantText !== null ? redactString(step.assistantText) : null,
    toolCalls: redactPayload(step.toolCalls),
    toolResultName: step.toolResultName !== null ? redactString(step.toolResultName) : null,
    toolResultContent:
      step.toolResultContent !== null ? redactString(step.toolResultContent) : null,
    errorMessage: step.errorMessage !== null ? redactString(step.errorMessage) : null,
  };
}

/**
 * Produces a portable `.replaylab-bundle.json` object, re-redacting every field
 * at export time even if the database row was already redacted.
 */
export function buildExportBundle(detail: RunDetail): ReplaylabBundle {
  const safeRun = {
    ...detail.run,
    name: redactString(detail.run.name),
    errorSummary:
      detail.run.errorSummary !== null ? redactString(detail.run.errorSummary) : null,
    tags: detail.run.tags.map((t) => redactString(t)),
  };

  return {
    format: REPLAYLAB_BUNDLE_FORMAT,
    version: REPLAYLAB_BUNDLE_VERSION,
    exportedAt: new Date().toISOString(),
    sourceApp: 'replaylab-ai',
    run: safeRun,
    steps: detail.steps.map(redactStep),
  };
}

export function sanitizeBundleFilename(runIdOrName: string): string {
  const slug = runIdOrName
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${slug || 'trace'}.replaylab-bundle.json`;
}

/**
 * Ensures CLI exports never write outside the configured `data` directory.
 */
export function resolveSafeBundleOutputPath(dataDir: string, requestedOut?: string): string {
  const resolvedDataDir = path.resolve(dataDir);
  fs.mkdirSync(resolvedDataDir, { recursive: true });
  const realDataDir = fs.realpathSync(resolvedDataDir);

  if (!requestedOut || !requestedOut.trim()) {
    throw new BundleValidationError('Output filename is required', 400);
  }

  const candidate = path.isAbsolute(requestedOut)
    ? path.resolve(requestedOut)
    : path.resolve(realDataDir, requestedOut);

  const relFromData = path.relative(realDataDir, candidate);
  if (
    !relFromData ||
    relFromData.startsWith('..') ||
    path.isAbsolute(relFromData)
  ) {
    throw new BundleValidationError(
      `Refusing to write outside data directory (${realDataDir})`,
      400
    );
  }

  const parentDir = path.dirname(candidate);
  fs.mkdirSync(parentDir, { recursive: true });
  const realParentDir = fs.realpathSync(parentDir);
  const parentRel = path.relative(realDataDir, realParentDir);
  if (parentRel.startsWith('..') || path.isAbsolute(parentRel)) {
    throw new BundleValidationError(
      `Refusing to write through symlink outside data directory (${realDataDir})`,
      400
    );
  }

  return path.join(realParentDir, path.basename(candidate));
}

export function parseUntrustedBundlePayload(
  rawInput: unknown,
  byteLength?: number
): ReplaylabBundle {
  const actualBytes =
    byteLength ??
    Buffer.byteLength(typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput ?? null), 'utf8');

  if (actualBytes > MAX_REPLAYLAB_BUNDLE_BYTES) {
    throw new BundleValidationError(
      `Bundle exceeds maximum allowed size (${MAX_REPLAYLAB_BUNDLE_BYTES} bytes)`,
      413
    );
  }

  let rawObj: unknown = rawInput;
  if (typeof rawInput === 'string') {
    try {
      rawObj = JSON.parse(rawInput);
    } catch {
      throw new BundleValidationError('Malformed bundle JSON', 400);
    }
  }

  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    throw new BundleValidationError('Bundle root must be a JSON object', 400);
  }

  const cleaned = stripPrototypePollution(rawObj) as Record<string, unknown>;

  if (cleaned.format !== REPLAYLAB_BUNDLE_FORMAT) {
    throw new BundleValidationError(
      `Invalid bundle format: expected "${REPLAYLAB_BUNDLE_FORMAT}"`,
      400
    );
  }

  if (cleaned.version !== REPLAYLAB_BUNDLE_VERSION) {
    throw new BundleValidationError(
      `Unsupported bundle version "${String(cleaned.version)}"; expected version ${REPLAYLAB_BUNDLE_VERSION}`,
      400
    );
  }

  const parsed = BundleEnvelopeSchema.safeParse(cleaned);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path?.length ? `${first.path.join('.')}: ` : '';
    throw new BundleValidationError(`Invalid bundle schema: ${where}${first?.message || 'rejected'}`, 400);
  }

  return parsed.data as ReplaylabBundle;
}

export function importUntrustedBundle(
  store: ReplaylabStore,
  rawInput: unknown,
  byteLength?: number
): RunDetail {
  const bundle = parseUntrustedBundlePayload(rawInput, byteLength);
  const reRedacted = buildExportBundle({
    run: bundle.run,
    steps: bundle.steps,
  });

  const importedId = `imp_${crypto.randomBytes(6).toString('hex')}`;
  const cleanTags = Array.from(
    new Set([
      ...reRedacted.run.tags.filter((t) => t !== 'imported').slice(0, 12),
      'imported',
    ])
  );

  store.createRun({
    id: importedId,
    name: reRedacted.run.name,
    source: 'imported',
    model: reRedacted.run.model,
    parentRunId: null,
    forkedFromStepIndex: null,
    tags: cleanTags,
  });

  const sortedSteps = [...reRedacted.steps].sort((a, b) => a.stepIndex - b.stepIndex);
  sortedSteps.forEach((step, idx) => {
    store.appendStep({
      runId: importedId,
      stepIndex: idx,
      kind: step.kind,
      model: step.model,
      statusCode: step.statusCode,
      latencyMs: step.latencyMs,
      promptTokens: step.promptTokens,
      completionTokens: step.completionTokens,
      totalTokens: step.totalTokens,
      requestHeaders: step.requestHeaders,
      requestBody: step.requestBody,
      responseBody: step.responseBody,
      assistantText: step.assistantText,
      toolCalls: step.toolCalls,
      toolResultName: step.toolResultName,
      toolResultContent: step.toolResultContent,
      errorMessage: step.errorMessage,
      streamed: step.streamed,
    });
  });

  return store.getRunDetail(importedId)!;
}
