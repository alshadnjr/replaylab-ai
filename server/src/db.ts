import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type {
  AgentRun,
  AgentStep,
  AssertionResult,
  ChatCompletionRequest,
  ChatMessage,
  RegressionTestSpec,
  RunDetail,
  RunSource,
  RunStatus,
  StepKind,
  ToolCall,
} from '@replaylab-ai/shared';
import {
  normalizeSearchQuery,
  redactHeaders,
  redactPayload,
  redactString,
} from '@replaylab-ai/shared';
import { estimateCostUsd } from './pricing.js';

export interface InsertRunInput {
  id?: string;
  name: string;
  source: RunSource;
  status?: RunStatus;
  model: string;
  parentRunId?: string | null;
  forkedFromStepIndex?: number | null;
  tags?: string[];
}

export interface InsertStepInput {
  id?: string;
  runId: string;
  stepIndex: number;
  kind: StepKind;
  model: string;
  statusCode: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requestHeaders: Record<string, string | string[] | undefined>;
  requestBody: ChatCompletionRequest;
  responseBody: Record<string, unknown> | null;
  assistantText: string | null;
  toolCalls: ToolCall[];
  toolResultName?: string | null;
  toolResultContent?: string | null;
  errorMessage?: string | null;
  streamed?: boolean;
}

export interface RunFilter {
  status?: string;
  source?: string;
  q?: string;
}

export class ReplaylabStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        model TEXT NOT NULL,
        step_count INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        total_latency_ms INTEGER NOT NULL DEFAULT 0,
        estimated_cost_usd REAL NOT NULL DEFAULT 0,
        parent_run_id TEXT,
        forked_from_step_index INTEGER,
        error_summary TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_runs_updated ON runs(updated_at DESC);

      CREATE TABLE IF NOT EXISTS steps (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        step_index INTEGER NOT NULL,
        kind TEXT NOT NULL,
        model TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        latency_ms INTEGER NOT NULL,
        prompt_tokens INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        request_headers_json TEXT NOT NULL,
        request_body_json TEXT NOT NULL,
        response_body_json TEXT,
        assistant_text TEXT,
        tool_calls_json TEXT NOT NULL DEFAULT '[]',
        tool_result_name TEXT,
        tool_result_content TEXT,
        error_message TEXT,
        streamed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_steps_run_idx ON steps(run_id, step_index ASC);

      CREATE TABLE IF NOT EXISTS regression_tests (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        source_run_id TEXT,
        source_step_index INTEGER NOT NULL,
        model TEXT NOT NULL,
        spec_json TEXT NOT NULL,
        last_result_json TEXT,
        created_at TEXT NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  createRun(input: InsertRunInput): AgentRun {
    const id = input.id || `run_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const tags = input.tags ?? [];
    const status: RunStatus = input.status ?? 'running';

    this.db
      .prepare(
        `INSERT INTO runs (
          id, name, source, status, model, step_count, total_tokens,
          total_latency_ms, estimated_cost_usd, parent_run_id,
          forked_from_step_index, error_summary, tags_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, NULL, ?, ?, ?)`
      )
      .run(
        id,
        redactString(input.name),
        input.source,
        status,
        input.model,
        input.parentRunId ?? null,
        input.forkedFromStepIndex ?? null,
        JSON.stringify(tags),
        now,
        now
      );

    return this.getRunById(id)!;
  }

  appendStep(input: InsertStepInput): AgentStep {
    const id = input.id || `stp_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    const safeHeaders = redactHeaders(input.requestHeaders);
    const safeRequestBody = redactPayload(input.requestBody);
    const safeResponseBody = input.responseBody ? redactPayload(input.responseBody) : null;
    const safeAssistantText = input.assistantText ? redactString(input.assistantText) : null;
    const safeToolCalls = redactPayload(input.toolCalls);
    const safeToolContent = input.toolResultContent
      ? redactString(input.toolResultContent)
      : null;
    const safeError = input.errorMessage ? redactString(input.errorMessage) : null;

    this.db
      .prepare(
        `INSERT INTO steps (
          id, run_id, step_index, kind, model, status_code, latency_ms,
          prompt_tokens, completion_tokens, total_tokens,
          request_headers_json, request_body_json, response_body_json,
          assistant_text, tool_calls_json, tool_result_name, tool_result_content,
          error_message, streamed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.runId,
        input.stepIndex,
        input.kind,
        input.model,
        input.statusCode,
        Math.max(0, Math.round(input.latencyMs)),
        input.promptTokens,
        input.completionTokens,
        input.totalTokens,
        JSON.stringify(safeHeaders),
        JSON.stringify(safeRequestBody),
        safeResponseBody ? JSON.stringify(safeResponseBody) : null,
        safeAssistantText,
        JSON.stringify(safeToolCalls),
        input.toolResultName ?? null,
        safeToolContent,
        safeError,
        input.streamed ? 1 : 0,
        now
      );

    this.recomputeRunAggregates(input.runId);
    return this.getStepById(id)!;
  }

  recomputeRunAggregates(runId: string): void {
    const steps = this.getStepsForRun(runId);
    const stepCount = steps.length;
    const totalTokens = steps.reduce((sum, s) => sum + s.totalTokens, 0);
    const totalLatencyMs = steps.reduce((sum, s) => sum + s.latencyMs, 0);
    const estimatedCostUsd = Number(
      steps
        .reduce((sum, s) => sum + estimateCostUsd(s.model, s.promptTokens, s.completionTokens), 0)
        .toFixed(6)
    );

    const lastStep = steps[steps.length - 1];
    const failedStep = [...steps].reverse().find((s) => s.kind === 'error' || s.statusCode >= 400 || Boolean(s.errorMessage));
    const status: RunStatus = failedStep
      ? 'failed'
      : lastStep
      ? 'completed'
      : 'running';

    const errorSummary = failedStep
      ? failedStep.errorMessage || `HTTP ${failedStep.statusCode} failure at step ${failedStep.stepIndex + 1}`
      : null;

    const latestModel =
      [...steps].reverse().find((s) => s.kind === 'llm' && s.model)?.model ||
      lastStep?.model ||
      'unknown';

    this.db
      .prepare(
        `UPDATE runs SET
          status = ?,
          model = ?,
          step_count = ?,
          total_tokens = ?,
          total_latency_ms = ?,
          estimated_cost_usd = ?,
          error_summary = ?,
          updated_at = ?
        WHERE id = ?`
      )
      .run(
        status,
        latestModel,
        stepCount,
        totalTokens,
        totalLatencyMs,
        estimatedCostUsd,
        errorSummary,
        new Date().toISOString(),
        runId
      );
  }

  markRunStatus(runId: string, status: RunStatus, errorSummary?: string | null): void {
    this.db
      .prepare(`UPDATE runs SET status = ?, error_summary = ?, updated_at = ? WHERE id = ?`)
      .run(status, errorSummary ?? null, new Date().toISOString(), runId);
  }

  listRuns(filter: RunFilter = {}): AgentRun[] {
    const rows = this.db
      .prepare(`SELECT * FROM runs ORDER BY updated_at DESC LIMIT 200`)
      .all() as Array<Record<string, unknown>>;

    return rows
      .map((row) => this.mapRun(row))
      .filter((run) => {
        if (filter.status && filter.status !== 'all' && run.status !== filter.status) {
          return false;
        }
        if (filter.source && filter.source !== 'all' && run.source !== filter.source) {
          return false;
        }
        const normalizedQuery = normalizeSearchQuery(filter.q);
        if (normalizedQuery) {
          const tokens = normalizedQuery.toLowerCase().split(' ').filter(Boolean);
          const hay = [
            run.id,
            run.name,
            run.model,
            run.errorSummary || '',
            ...run.tags,
          ]
            .join(' ')
            .toLowerCase();
          return tokens.every((token) => hay.includes(token));
        }
        return true;
      });
  }

  getRunById(runId: string): AgentRun | null {
    const row = this.db.prepare(`SELECT * FROM runs WHERE id = ?`).get(runId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapRun(row) : null;
  }

  getRunDetail(runId: string): RunDetail | null {
    const run = this.getRunById(runId);
    if (!run) return null;
    const steps = this.getStepsForRun(runId);
    return { run, steps };
  }

  deleteRun(runId: string): boolean {
    const result = this.db.prepare(`DELETE FROM runs WHERE id = ?`).run(runId);
    return Number(result.changes) > 0;
  }

  clearDemoRuns(): void {
    this.db.prepare(`DELETE FROM runs WHERE source = 'demo'`).run();
  }

  getStepsForRun(runId: string): AgentStep[] {
    const rows = this.db
      .prepare(`SELECT * FROM steps WHERE run_id = ? ORDER BY step_index ASC`)
      .all(runId) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapStep(row));
  }

  getStepById(stepId: string): AgentStep | null {
    const row = this.db.prepare(`SELECT * FROM steps WHERE id = ?`).get(stepId) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapStep(row) : null;
  }

  /**
   * Finds an active recent proxy run whose message history forms an exact prefix
   * of incomingMessages, enabling zero-config multi-turn session grouping.
   */
  findContinuationRun(incomingMessages: ChatMessage[]): {
    run: AgentRun;
    nextStepIndex: number;
    newlyAddedToolMessages: ChatMessage[];
  } | null {
    if (!incomingMessages || incomingMessages.length < 2) return null;

    const safeIncoming = redactPayload(incomingMessages);
    const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const recentRuns = this.db
      .prepare(
        `SELECT * FROM runs WHERE source = 'proxy' AND updated_at >= ? ORDER BY updated_at DESC LIMIT 20`
      )
      .all(cutoffIso) as Array<Record<string, unknown>>;

    for (const rawRun of recentRuns) {
      const run = this.mapRun(rawRun);
      const steps = this.getStepsForRun(run.id);
      const lastLlmStep = [...steps].reverse().find((s) => s.kind === 'llm');
      if (!lastLlmStep) continue;

      const prevMsgs = lastLlmStep.requestBody?.messages || [];
      if (safeIncoming.length <= prevMsgs.length) continue;

      const prefixMatches = prevMsgs.every(
        (m, idx) =>
          safeIncoming[idx]?.role === m.role &&
          (safeIncoming[idx]?.content ?? null) === (m.content ?? null)
      );
      if (!prefixMatches) continue;

      // Also verify the next message matches the previous assistant output if present
      const afterPrefix = safeIncoming.slice(prevMsgs.length);
      const toolMessages = afterPrefix.filter((m) => m.role === 'tool');
      return {
        run,
        nextStepIndex: steps.length,
        newlyAddedToolMessages: toolMessages,
      };
    }

    return null;
  }

  saveRegressionTest(
    spec: RegressionTestSpec,
    lastResults?: AssertionResult[]
  ): RegressionTestSpec {
    const safeSpec = redactPayload(spec);
    this.db
      .prepare(
        `INSERT INTO regression_tests (
          id, slug, name, description, source_run_id, source_step_index, model, spec_json, last_result_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          source_run_id = excluded.source_run_id,
          source_step_index = excluded.source_step_index,
          model = excluded.model,
          spec_json = excluded.spec_json,
          last_result_json = excluded.last_result_json`
      )
      .run(
        safeSpec.id,
        safeSpec.slug,
        safeSpec.name,
        safeSpec.description,
        safeSpec.sourceRunId,
        safeSpec.sourceStepIndex,
        safeSpec.model,
        JSON.stringify(safeSpec),
        lastResults ? JSON.stringify(lastResults) : null,
        safeSpec.createdAt
      );
    return safeSpec;
  }

  listRegressionTests(): Array<{
    spec: RegressionTestSpec;
    lastResults: AssertionResult[] | null;
  }> {
    const rows = this.db
      .prepare(`SELECT * FROM regression_tests ORDER BY created_at DESC`)
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      spec: JSON.parse(String(r.spec_json)) as RegressionTestSpec,
      lastResults: r.last_result_json
        ? (JSON.parse(String(r.last_result_json)) as AssertionResult[])
        : null,
    }));
  }

  updateRegressionTestResult(slug: string, results: AssertionResult[]): void {
    this.db
      .prepare(`UPDATE regression_tests SET last_result_json = ? WHERE slug = ?`)
      .run(JSON.stringify(results), slug);
  }

  deleteRegressionTest(idOrSlug: string): boolean {
    const res = this.db
      .prepare(`DELETE FROM regression_tests WHERE id = ? OR slug = ?`)
      .run(idOrSlug, idOrSlug);
    return Number(res.changes) > 0;
  }

  private mapRun(row: Record<string, unknown>): AgentRun {
    return {
      id: String(row.id),
      name: String(row.name),
      source: String(row.source) as RunSource,
      status: String(row.status) as RunStatus,
      model: String(row.model),
      stepCount: Number(row.step_count),
      totalTokens: Number(row.total_tokens),
      totalLatencyMs: Number(row.total_latency_ms),
      estimatedCostUsd: Number(row.estimated_cost_usd),
      parentRunId: row.parent_run_id ? String(row.parent_run_id) : null,
      forkedFromStepIndex:
        row.forked_from_step_index !== null && row.forked_from_step_index !== undefined
          ? Number(row.forked_from_step_index)
          : null,
      errorSummary: row.error_summary ? String(row.error_summary) : null,
      tags: JSON.parse(String(row.tags_json || '[]')) as string[],
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private mapStep(row: Record<string, unknown>): AgentStep {
    return {
      id: String(row.id),
      runId: String(row.run_id),
      stepIndex: Number(row.step_index),
      kind: String(row.kind) as StepKind,
      model: String(row.model),
      statusCode: Number(row.status_code),
      latencyMs: Number(row.latency_ms),
      promptTokens: Number(row.prompt_tokens),
      completionTokens: Number(row.completion_tokens),
      totalTokens: Number(row.total_tokens),
      requestHeaders: JSON.parse(String(row.request_headers_json || '{}')) as Record<
        string,
        string
      >,
      requestBody: JSON.parse(String(row.request_body_json || '{}')) as ChatCompletionRequest,
      responseBody: row.response_body_json
        ? (JSON.parse(String(row.response_body_json)) as Record<string, unknown>)
        : null,
      assistantText: row.assistant_text ? String(row.assistant_text) : null,
      toolCalls: JSON.parse(String(row.tool_calls_json || '[]')) as ToolCall[],
      toolResultName: row.tool_result_name ? String(row.tool_result_name) : null,
      toolResultContent: row.tool_result_content ? String(row.tool_result_content) : null,
      errorMessage: row.error_message ? String(row.error_message) : null,
      streamed: Boolean(row.streamed),
      createdAt: String(row.created_at),
    };
  }
}
