import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssertionResult,
  AssertionRule,
  ChatCompletionRequest,
  ChatMessage,
  RecordedToolStub,
  RegressionTestSpec,
  ToolCall,
} from '@replaylab-ai/shared';
import { evaluateAssertions, redactPayload } from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import type { ReplaylabStore } from './db.js';
import { collectRecordedToolStubs, matchRecordedToolOutput } from './replay.js';

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `test-${crypto.randomBytes(3).toString('hex')}`;
}

export interface CreateTestInput {
  runId: string;
  stepIndex: number;
  name: string;
  description: string;
  model: string;
  messages: ChatMessage[];
  assertions: AssertionRule[];
  exportToDisk?: boolean;
}

export function createTestSpecFromRun(
  store: ReplaylabStore,
  input: CreateTestInput
): RegressionTestSpec {
  const detail = store.getRunDetail(input.runId);
  if (!detail) {
    throw new Error(`Run "${input.runId}" not found`);
  }

  const anchorStep =
    detail.steps[Math.max(0, Math.min(input.stepIndex, detail.steps.length - 1))];
  const lastStep =
    [...detail.steps].reverse().find((s) => s.kind !== 'tool_stub') || anchorStep;
  const stubs = collectRecordedToolStubs(detail.steps);
  const slug = `${slugify(input.name)}-${crypto.randomBytes(2).toString('hex')}`;

  return redactPayload<RegressionTestSpec>({
    id: `tst_${crypto.randomBytes(6).toString('hex')}`,
    slug,
    name: input.name.trim(),
    description: input.description.trim() || `Regression check captured from ${detail.run.name}`,
    sourceRunId: detail.run.id,
    sourceStepIndex: input.stepIndex,
    model: input.model.trim() || detail.run.model,
    requestMessages: input.messages,
    tools: anchorStep?.requestBody?.tools,
    recordedToolStubs: stubs,
    assertions: input.assertions,
    baselineOutput: lastStep
      ? {
          assistantText: lastStep.assistantText,
          toolCalls: lastStep.toolCalls,
          statusCode: lastStep.statusCode,
          latencyMs: lastStep.latencyMs,
          totalTokens: lastStep.totalTokens,
          errorMessage: lastStep.errorMessage,
        }
      : undefined,
    createdAt: new Date().toISOString(),
  });
}

export function exportTestSpecToDisk(
  testsDir: string,
  spec: RegressionTestSpec
): string {
  fs.mkdirSync(testsDir, { recursive: true });
  const filePath = path.join(testsDir, `${spec.slug}.replaylab-test.json`);
  const cleanSpec = redactPayload(spec);
  fs.writeFileSync(filePath, `${JSON.stringify(cleanSpec, null, 2)}\n`, 'utf8');
  return filePath;
}

export function loadTestSpecsFromDisk(
  testsDir: string,
  ...extraDirs: Array<string | undefined>
): RegressionTestSpec[] {
  const seenDirs = new Set<string>();
  const dirs: string[] = [];
  for (const dir of [testsDir, ...extraDirs]) {
    if (dir && !seenDirs.has(dir)) {
      seenDirs.add(dir);
      dirs.push(dir);
    }
  }
  const bySlug = new Map<string, RegressionTestSpec>();

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.replaylab-test.json') || f.endsWith('.rewind-test.json'));
    for (const file of entries.sort()) {
      try {
        const raw = fs.readFileSync(path.join(dir, file), 'utf8');
        const parsed = JSON.parse(raw) as RegressionTestSpec;
        if (parsed.slug && !bySlug.has(parsed.slug)) {
          bySlug.set(parsed.slug, parsed);
        }
      } catch {
        // Skip malformed external file gracefully
      }
    }
  }
  return Array.from(bySlug.values());
}

export function removeTestSpecFromDisk(
  testsDir: string,
  slug: string,
  ...extraDirs: Array<string | undefined>
): void {
  const candidates: string[] = [];
  for (const dir of [testsDir, ...extraDirs]) {
    if (!dir) continue;
    candidates.push(
      path.join(dir, `${slug}.replaylab-test.json`),
      path.join(dir, `${slug}.rewind-test.json`)
    );
  }
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore read-only deployment bundle paths (e.g., EROFS on serverless /var/task)
    }
  }
}

export async function runRegressionSpec(
  spec: RegressionTestSpec,
  options: {
    mode: 'offline' | 'live';
    config: ReplaylabConfig;
    upstreamKey?: string;
    upstreamBaseUrl?: string;
  }
): Promise<{
  slug: string;
  name: string;
  passed: boolean;
  assertions: AssertionResult[];
  outputText: string | null;
}> {
  if (options.mode === 'offline') {
    const baseline = spec.baselineOutput ?? {
      assistantText: null,
      toolCalls: [],
      statusCode: 500,
      latencyMs: 0,
      totalTokens: 0,
      errorMessage: 'No baseline output recorded on this test spec',
    };
    const assertions = evaluateAssertions(spec.assertions, baseline);
    return {
      slug: spec.slug,
      name: spec.name,
      passed: assertions.every((a) => a.passed),
      assertions,
      outputText: baseline.assistantText,
    };
  }

  const baseUrl = (
    options.upstreamBaseUrl ||
    options.config.upstreamBaseUrl ||
    'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  const apiKey = options.upstreamKey?.trim() || options.config.upstreamApiKey;
  if (!apiKey && !options.upstreamBaseUrl) {
    return {
      slug: spec.slug,
      name: spec.name,
      passed: false,
      assertions: [
        {
          ruleId: 'live_auth',
          type: 'status_ok',
          passed: false,
          message: 'OPENAI_API_KEY is required for --live regression mode.',
        },
      ],
      outputText: null,
    };
  }

  let conversation: ChatMessage[] = [...spec.requestMessages];
  let totalLatencyMs = 0;
  let totalTokens = 0;
  let lastStatusCode = 502;
  let lastText: string | null = null;
  let lastTools: ToolCall[] = [];
  let lastError: string | null = null;
  const collectedTools: ToolCall[] = [];

  for (let turn = 0; turn < 4; turn += 1) {
    const reqBody: ChatCompletionRequest = {
      model: spec.model,
      messages: conversation,
      stream: false,
    };
    if (spec.tools && spec.tools.length > 0) {
      reqBody.tools = spec.tools;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const startedAt = Date.now();
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(reqBody),
      });
      totalLatencyMs += Date.now() - startedAt;
      lastStatusCode = res.status;

      const raw = await res.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        lastError = 'Non-JSON response from upstream';
      }

      if (!res.ok) {
        const errObj = parsed?.error as Record<string, unknown> | undefined;
        lastError = errObj?.message ? String(errObj.message) : `Upstream HTTP ${res.status}`;
        break;
      }

      if (parsed) {
        const choices = Array.isArray(parsed.choices)
          ? (parsed.choices as Array<Record<string, unknown>>)
          : [];
        const msg = (choices[0]?.message || {}) as Record<string, unknown>;
        lastText = typeof msg.content === 'string' ? msg.content : null;
        lastTools = Array.isArray(msg.tool_calls) ? (msg.tool_calls as ToolCall[]) : [];
        collectedTools.push(...lastTools);
        const usage = (parsed.usage || {}) as Record<string, unknown>;
        totalTokens += Number(usage.total_tokens || 0);
      }

      if (lastTools.length === 0) break;

      // Safe tool stubbing during regression test run
      conversation = [
        ...conversation,
        { role: 'assistant', content: lastText, tool_calls: lastTools },
      ];
      for (const tc of lastTools) {
        const stub: RecordedToolStub = matchRecordedToolOutput(tc, spec.recordedToolStubs);
        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.function.name,
          content: stub.output,
        });
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      break;
    }
  }

  const assertions = evaluateAssertions(spec.assertions, {
    statusCode: lastStatusCode,
    assistantText: lastText,
    toolCalls: collectedTools,
    latencyMs: totalLatencyMs,
    totalTokens,
    errorMessage: lastError,
  });

  return {
    slug: spec.slug,
    name: spec.name,
    passed: assertions.every((a) => a.passed),
    assertions,
    outputText: lastText,
  };
}
