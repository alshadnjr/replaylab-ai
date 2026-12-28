import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssertionResult,
  AssertionRule,
  ChatMessage,
  RegressionTestSpec,
  ToolCall,
} from '@replaylab-ai/shared';
import { evaluateAssertions, redactPayload } from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import type { ReplaylabStore } from './db.js';
import { buildRecordedTurns, runAgentAgainstSpec } from './playback.js';
import { collectRecordedToolStubs, matchRecordedToolOutput } from './replay.js';
import {
  buildUpstreamBody,
  callUpstream,
  detectUpstreamApi,
  extractRequestParams,
} from './upstream.js';

const MAX_LIVE_TURNS = 4;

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
  // A tool result has no request of its own, so use the model call it belongs to.
  const llmAnchor =
    anchorStep?.kind === 'tool_stub'
      ? detail.steps.find((s) => s.stepIndex > anchorStep.stepIndex && s.kind !== 'tool_stub') ??
        lastStep
      : anchorStep;
  const requestParams = extractRequestParams(llmAnchor?.requestBody);
  // These point at conversations stored by the provider, which expire.
  delete requestParams.previous_response_id;
  delete requestParams.conversation;
  const model = input.model.trim() || detail.run.model;
  const stubs = collectRecordedToolStubs(detail.steps);
  const slug = `${slugify(input.name)}-${crypto.randomBytes(2).toString('hex')}`;

  return redactPayload<RegressionTestSpec>({
    id: `tst_${crypto.randomBytes(6).toString('hex')}`,
    slug,
    name: input.name.trim(),
    description: input.description.trim() || `Regression check captured from ${detail.run.name}`,
    sourceRunId: detail.run.id,
    sourceStepIndex: input.stepIndex,
    model,
    requestMessages: input.messages,
    tools: llmAnchor?.requestBody?.tools,
    api: detectUpstreamApi(llmAnchor?.requestBody),
    requestParams,
    recordedTurns: llmAnchor
      ? buildRecordedTurns({
          run: detail.run,
          steps: detail.steps,
          anchor: llmAnchor,
          messages: input.messages,
          model,
        })
      : undefined,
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

const ASSERTION_TYPES = new Set<string>([
  'status_ok',
  'json_valid',
  'contains_text',
  'not_contains_text',
  'tool_called',
  'max_latency_ms',
  'max_tokens',
]);

function findSpecProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'is not a JSON object';
  const spec = value as Partial<RegressionTestSpec>;
  if (typeof spec.slug !== 'string' || !spec.slug) return 'has no "slug"';
  if (typeof spec.name !== 'string' || !spec.name) return 'has no "name"';
  if (typeof spec.model !== 'string' || !spec.model) return 'has no "model"';
  if (!Array.isArray(spec.requestMessages)) return 'has no "requestMessages" list';
  if (!Array.isArray(spec.recordedToolStubs)) return 'has no "recordedToolStubs" list';
  if (!Array.isArray(spec.assertions) || spec.assertions.length === 0) return 'has no checks';
  const unknown = spec.assertions.find((a) => !ASSERTION_TYPES.has(a?.type));
  return unknown ? `has an unknown check type "${String(unknown?.type)}"` : null;
}

/** Reads every test file, and reports broken ones so CI can fail instead of skipping them. */
export function readTestSpecs(dirs: Array<string | undefined>): {
  specs: RegressionTestSpec[];
  problems: string[];
} {
  const bySlug = new Map<string, RegressionTestSpec>();
  const problems: string[] = [];

  for (const dir of new Set(dirs)) {
    if (!dir || !fs.existsSync(dir)) continue;
    const entries = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.replaylab-test.json') || f.endsWith('.rewind-test.json'));
    for (const file of entries.sort()) {
      const filePath = path.join(dir, file);
      try {
        const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const problem = findSpecProblem(parsed);
        if (problem) {
          problems.push(`${filePath} ${problem}`);
          continue;
        }
        const spec = parsed as RegressionTestSpec;
        if (!bySlug.has(spec.slug)) bySlug.set(spec.slug, spec);
      } catch (err) {
        problems.push(
          `${filePath} cannot be read: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }
  return { specs: Array.from(bySlug.values()), problems };
}

export function loadTestSpecsFromDisk(
  testsDir: string,
  ...extraDirs: Array<string | undefined>
): RegressionTestSpec[] {
  return readTestSpecs([testsDir, ...extraDirs]).specs;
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

export interface RegressionRunOptions {
  /** `offline` checks the saved answer, `live` calls the model, `agent` runs a real agent. */
  mode: 'offline' | 'live' | 'agent';
  config: ReplaylabConfig;
  upstreamKey?: string;
  upstreamBaseUrl?: string;
  /** Only for `agent` mode. It comes from the command line, never from a test file. */
  agent?: { command: string; live: boolean; timeoutMs?: number; allowPromptChanges?: boolean };
}

export interface RegressionRunResult {
  slug: string;
  name: string;
  passed: boolean;
  assertions: AssertionResult[];
  outputText: string | null;
  /** Differences in the agent's behaviour, and why it could not be checked. */
  problems: string[];
  commandOutput?: string;
}

function toResult(
  spec: RegressionTestSpec,
  assertions: AssertionResult[],
  outputText: string | null,
  problems: string[] = []
): RegressionRunResult {
  return {
    slug: spec.slug,
    name: spec.name,
    passed: problems.length === 0 && assertions.every((a) => a.passed),
    assertions,
    outputText,
    problems,
  };
}

async function runAgentSpec(
  spec: RegressionTestSpec,
  options: RegressionRunOptions & { agent: NonNullable<RegressionRunOptions['agent']> }
): Promise<RegressionRunResult> {
  const { upstreamBaseUrl, config, agent } = options;
  const { problems, reply, commandOutput } = await runAgentAgainstSpec(spec, {
    ...agent,
    config: upstreamBaseUrl ? { ...config, upstreamBaseUrl } : config,
  });
  // Playback answers instantly, so a speed limit would always pass and prove nothing.
  const rules = agent.live
    ? spec.assertions
    : spec.assertions.filter((a) => a.type !== 'max_latency_ms');
  const assertions = reply ? evaluateAssertions(rules, reply) : [];
  return { ...toResult(spec, assertions, reply?.assistantText ?? null, problems), commandOutput };
}

export async function runRegressionSpec(
  spec: RegressionTestSpec,
  options: RegressionRunOptions
): Promise<RegressionRunResult> {
  if (options.agent) return runAgentSpec(spec, { ...options, agent: options.agent });

  // Tools called before the saved step are part of the conversation being tested.
  const savedToolCalls = spec.requestMessages.flatMap((m) => m.tool_calls ?? []);

  if (options.mode === 'offline') {
    const baseline = spec.baselineOutput ?? {
      assistantText: null,
      toolCalls: [],
      statusCode: 500,
      latencyMs: 0,
      totalTokens: 0,
      errorMessage: 'No baseline output recorded on this test spec',
    };
    const target = { ...baseline, toolCalls: [...savedToolCalls, ...baseline.toolCalls] };
    return toResult(spec, evaluateAssertions(spec.assertions, target), baseline.assistantText);
  }

  const apiKey = options.upstreamKey?.trim() || options.config.upstreamApiKey;
  if (!apiKey && !options.upstreamBaseUrl) {
    return toResult(spec, [], null, ['OPENAI_API_KEY is required for --live tests.']);
  }

  const api = spec.api ?? 'chat';
  let conversation: ChatMessage[] = [...spec.requestMessages];
  let totalLatencyMs = 0;
  let totalTokens = 0;
  const collectedTools: ToolCall[] = [...savedToolCalls];

  for (let turn = 0; ; turn += 1) {
    const result = await callUpstream({
      baseUrl: options.upstreamBaseUrl || options.config.upstreamBaseUrl,
      api,
      apiKey,
      body: buildUpstreamBody({
        api,
        model: spec.model,
        messages: conversation,
        tools: spec.tools,
        params: spec.requestParams,
      }),
    });
    totalLatencyMs += result.latencyMs;
    totalTokens += result.totalTokens;
    collectedTools.push(...result.toolCalls);

    const wantsMoreTools = result.toolCalls.length > 0 && !result.errorMessage;
    if (!wantsMoreTools || turn === MAX_LIVE_TURNS - 1) {
      const assertions = evaluateAssertions(spec.assertions, {
        statusCode: result.statusCode,
        assistantText: result.assistantText,
        toolCalls: collectedTools,
        latencyMs: totalLatencyMs,
        totalTokens,
        errorMessage: result.errorMessage,
      });
      return toResult(spec, assertions, result.assistantText);
    }

    // Recorded outputs stand in for the tools, so a test never runs a real one.
    conversation = [
      ...conversation,
      { role: 'assistant', content: result.assistantText, tool_calls: result.toolCalls },
      ...result.toolCalls.map(
        (tc): ChatMessage => ({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.function.name,
          content: matchRecordedToolOutput(tc, spec.recordedToolStubs).output,
        })
      ),
    ];
  }
}
