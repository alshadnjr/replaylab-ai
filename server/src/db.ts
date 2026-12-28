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
  /** Leave out to append after the last recorded step. */
  stepIndex?: number;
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

const MAX_LISTED_RUNS = 200;

// Parents first, because of the foreign keys.
const TABLES = ['runs', 'steps', 'regression_tests'] as const;

type StoreRow = Record<string, string | number | null>;

/** Every stored row, so that a store can be rebuilt somewhere else. */
export type StoreSnapshot = Record<(typeof TABLES)[number], StoreRow[]>;

function sameMessage(a: ChatMessage | undefined, b: ChatMessage): boolean {
  return (
    a?.role === b.role &&
    JSON.stringify(a.content ?? null) === JSON.stringify(b.content ?? null) &&
    (a.tool_calls ?? []).map((t) => t.id).join() === (b.tool_calls ?? []).map((t) => t.id).join()
  );
}

function startsWithMessages(messages: ChatMessage[], prefix: ChatMessage[]): boolean {
  return (
    messages.length >= prefix.length && prefix.every((m, idx) => sameMessage(messages[idx], m))
  );
}

/** Does the conversation carry on from this step's answer, or from someone else's? */
function compareAssistantTurn(
  step: AgentStep,
  added: ChatMessage[]
): 'same' | 'different' | 'unclear' {
  const recordedIds = new Set(step.toolCalls.map((t) => t.id).filter(Boolean));
  const sentIds = added.flatMap((m) => [
    ...(m.tool_calls ?? []).map((t) => t.id),
    ...(m.tool_call_id ? [m.tool_call_id] : []),
  ]);
  if (recordedIds.size > 0 && sentIds.length > 0) {
    return sentIds.some((id) => recordedIds.has(id)) ? 'same' : 'different';
  }
  const reply = added.find((m) => m.role === 'assistant');
  const isSameText =
    typeof reply?.content === 'string' &&
    reply.content.trim() !== '' &&
    reply.content.trim() === step.assistantText?.trim();
  return isSameText ? 'same' : 'unclear';
}

function isFailedStep(step: AgentStep): boolean {
  return step.kind === 'error' || step.statusCode >= 400 || Boolean(step.errorMessage);
}

/**
 * A failure counts only if the agent never got past it. It got past it when a later
 * successful turn sent the same conversation again, which is what a retry does. A replay is
 * judged by its new turn alone, because the steps before the fork are copied history.
 */
function findUnrecoveredFailure(steps: AgentStep[], isReplay: boolean): AgentStep | undefined {
  const turns = steps.filter((s) => s.kind !== 'tool_stub');
  if (isReplay) {
    const last = turns[turns.length - 1];
    return last && isFailedStep(last) ? last : undefined;
  }
  return turns.findLast(
    (step, idx) =>
      isFailedStep(step) &&
      !turns
        .slice(idx + 1)
        .some(
          (later) =>
            !isFailedStep(later) &&
            startsWithMessages(later.requestBody?.messages ?? [], step.requestBody?.messages ?? [])
        )
  );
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

  snapshot(): StoreSnapshot {
    const read = (table: string) => this.db.prepare(`SELECT * FROM ${table}`).all() as StoreRow[];
    return Object.fromEntries(TABLES.map((table) => [table, read(table)])) as StoreSnapshot;
  }

  /** Fills an empty store from a snapshot. Column names come from the schema, not the snapshot. */
  restore(snapshot: StoreSnapshot): void {
    this.db.exec('BEGIN');
    try {
      for (const table of TABLES) {
        const columns = this.db
          .prepare(`PRAGMA table_info(${table})`)
          .all()
          .map((column) => String(column.name));
        const insert = this.db.prepare(
          `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`
        );
        for (const row of snapshot[table]) insert.run(...columns.map((name) => row[name] ?? null));
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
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
    const stepIndex = this.resolveStepIndex(input.runId, input.stepIndex);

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
        stepIndex,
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

  /**
   * Picks the index while inserting, not when the request started: parallel model calls in
   * one run would otherwise all reserve the same number and hide each other in the UI.
   */
  private resolveStepIndex(runId: string, requested?: number): number {
    if (requested !== undefined && Number.isInteger(requested) && requested >= 0) {
      const taken = this.db
        .prepare(`SELECT 1 FROM steps WHERE run_id = ? AND step_index = ?`)
        .get(runId, requested);
      if (!taken) return requested;
    }
    const row = this.db
      .prepare(`SELECT COALESCE(MAX(step_index), -1) + 1 AS next FROM steps WHERE run_id = ?`)
      .get(runId) as { next: number };
    return Number(row.next);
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
    const isReplay = this.getRunById(runId)?.source === 'replay';
    const failedStep = findUnrecoveredFailure(steps, isReplay);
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
    // Filter inside SQL so a search covers every run, not only the newest page.
    const where: string[] = [];
    const params: string[] = [];
    if (filter.status && filter.status !== 'all') {
      where.push('status = ?');
      params.push(filter.status);
    }
    if (filter.source && filter.source !== 'all') {
      where.push('source = ?');
      params.push(filter.source);
    }
    for (const token of normalizeSearchQuery(filter.q).split(' ').filter(Boolean)) {
      where.push(
        `(id || ' ' || name || ' ' || model || ' ' || COALESCE(error_summary, '') || ' ' || tags_json) LIKE ? ESCAPE '\\'`
      );
      params.push(`%${token.replace(/[\\%_]/g, '\\$&')}%`);
    }
    const rows = this.db
      .prepare(
        `SELECT * FROM runs ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY updated_at DESC, rowid DESC LIMIT ${MAX_LISTED_RUNS}`
      )
      .all(...params) as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapRun(row));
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
   * Finds the recent proxy run that incomingMessages continues, so multi-turn sessions are
   * grouped without any setup. Agents that start from the same prompt are told apart by the
   * assistant turn they send back. If that is unclear, a new run is started, because mixing
   * two agents in one trace is worse than splitting one agent in two.
   */
  findContinuationRun(incomingMessages: ChatMessage[]): {
    run: AgentRun;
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

    const possible: Array<{ run: AgentRun; prefixLength: number }> = [];
    for (const rawRun of recentRuns) {
      const run = this.mapRun(rawRun);
      const lastLlmStep = this.getStepsForRun(run.id).findLast((s) => s.kind === 'llm');
      if (!lastLlmStep) continue;

      const prevMsgs = lastLlmStep.requestBody?.messages || [];
      if (safeIncoming.length <= prevMsgs.length || !startsWithMessages(safeIncoming, prevMsgs)) {
        continue;
      }

      const candidate = { run, prefixLength: prevMsgs.length };
      const match = compareAssistantTurn(lastLlmStep, safeIncoming.slice(prevMsgs.length));
      if (match === 'same') return this.toContinuation(candidate, safeIncoming);
      if (match === 'unclear') possible.push(candidate);
    }
    return possible.length === 1 ? this.toContinuation(possible[0], safeIncoming) : null;
  }

  private toContinuation(
    { run, prefixLength }: { run: AgentRun; prefixLength: number },
    messages: ChatMessage[]
  ) {
    return {
      run,
      newlyAddedToolMessages: messages.slice(prefixLength).filter((m) => m.role === 'tool'),
    };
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
