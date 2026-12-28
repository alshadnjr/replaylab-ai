export type RunStatus = 'running' | 'completed' | 'failed';
export type RunSource = 'proxy' | 'replay' | 'demo' | 'imported';

export const REPLAYLAB_BUNDLE_FORMAT = 'replaylab-bundle' as const;
export const REPLAYLAB_BUNDLE_VERSION = 1 as const;
export const MAX_REPLAYLAB_BUNDLE_BYTES = 2 * 1024 * 1024;

export type StepKind =
  | 'llm'
  | 'tool_stub'
  | 'error';

export interface ToolCallFunction {
  name: string;
  arguments: string;
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: ToolCallFunction;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  tools?: Array<Record<string, unknown>>;
  tool_choice?: unknown;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  response_format?: unknown;
  [key: string]: unknown;
}

export interface AgentRun {
  id: string;
  name: string;
  source: RunSource;
  status: RunStatus;
  model: string;
  stepCount: number;
  totalTokens: number;
  totalLatencyMs: number;
  estimatedCostUsd: number;
  parentRunId: string | null;
  forkedFromStepIndex: number | null;
  errorSummary: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AgentStep {
  id: string;
  runId: string;
  stepIndex: number;
  kind: StepKind;
  model: string;
  statusCode: number;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  requestHeaders: Record<string, string>;
  requestBody: ChatCompletionRequest;
  responseBody: Record<string, unknown> | null;
  assistantText: string | null;
  toolCalls: ToolCall[];
  toolResultName: string | null;
  toolResultContent: string | null;
  errorMessage: string | null;
  streamed: boolean;
  createdAt: string;
}

export interface RunDetail {
  run: AgentRun;
  steps: AgentStep[];
}

export type AssertionType =
  | 'status_ok'
  | 'json_valid'
  | 'contains_text'
  | 'not_contains_text'
  | 'tool_called'
  | 'max_latency_ms'
  | 'max_tokens';

export interface AssertionRule {
  id: string;
  type: AssertionType;
  value?: string | number;
  description?: string;
}

export interface AssertionResult {
  ruleId: string;
  type: AssertionType;
  passed: boolean;
  message: string;
}

export interface RecordedToolStub {
  toolName: string;
  callArguments?: string;
  output: string;
}

/** One recorded model call, replayed to the real agent by `replaylab-ai test --agent`. */
export interface RecordedTurn {
  model: string;
  toolNames: string[];
  /** How many messages are the same as in the turn before, so long chats are not repeated. */
  reuse: number;
  messages: ChatMessage[];
  response: {
    statusCode: number;
    assistantText: string | null;
    toolCalls: ToolCall[];
    promptTokens: number;
    completionTokens: number;
    errorMessage: string | null;
  };
}

export interface RegressionTestSpec {
  id: string;
  slug: string;
  name: string;
  description: string;
  sourceRunId: string | null;
  sourceStepIndex: number;
  model: string;
  requestMessages: ChatMessage[];
  tools?: Array<Record<string, unknown>>;
  /** Which endpoint the agent used. Older specs leave it out and use chat completions. */
  api?: 'chat' | 'responses';
  /** Recorded settings such as temperature, seed, and response_format. */
  requestParams?: Record<string, unknown>;
  recordedTurns?: RecordedTurn[];
  recordedToolStubs: RecordedToolStub[];
  assertions: AssertionRule[];
  baselineOutput?: {
    assistantText: string | null;
    toolCalls: ToolCall[];
    statusCode: number;
    latencyMs: number;
    totalTokens: number;
    errorMessage: string | null;
  };
  createdAt: string;
}

export interface DiffLine {
  type: 'same' | 'added' | 'removed';
  text: string;
}

export type ToolStubPreset = 'custom' | 'timeout' | 'rate_limit' | 'malformed_payload';

export const TOOL_STUB_PRESETS: Record<
  Exclude<ToolStubPreset, 'custom'>,
  { label: string; output: string }
> = {
  timeout: {
    label: 'Timeout',
    output: JSON.stringify(
      {
        error: {
          code: 'ETIMEDOUT',
          message: 'Tool execution timed out after 10000ms (simulated stub override)',
        },
      },
      null,
      2
    ),
  },
  rate_limit: {
    label: 'Rate Limit',
    output: JSON.stringify(
      {
        error: {
          code: 429,
          message: 'Upstream tool rate limit exceeded; retry after 60s (simulated stub override)',
        },
      },
      null,
      2
    ),
  },
  malformed_payload: {
    label: 'Malformed Payload',
    output: '{"orderId":"ORD-9041","status":"truncated_payload',
  },
};

export interface ToolStubOverride {
  toolName: string;
  output: string;
  preset?: ToolStubPreset;
}

export interface ModifiedToolStubSummary {
  toolName: string;
  originalOutput: string;
  overriddenOutput: string;
  preset?: ToolStubPreset;
}

export interface ReplayPayload {
  fromStepIndex: number;
  model?: string;
  temperature?: number;
  editedMessages?: ChatMessage[];
  responseFormat?: unknown;
  simulateDemoFix?: boolean;
  toolStubOverrides?: ToolStubOverride[];
}

export interface ReplayComparison {
  originalRun: AgentRun;
  replayedRun: AgentRun;
  originalStep: AgentStep;
  replayedStep: AgentStep;
  originalOutputText: string;
  replayedOutputText: string;
  diffLines: DiffLine[];
  tokenDelta: number;
  latencyDeltaMs: number;
  injectedToolStubs: RecordedToolStub[];
  modifiedToolStubs?: ModifiedToolStubSummary[];
  /** Set when a sample was replayed without a model, so the UI never presents it as real. */
  simulation?: { fixApplied: boolean; note: string };
}

export interface ReplaylabBundle {
  format: typeof REPLAYLAB_BUNDLE_FORMAT;
  version: typeof REPLAYLAB_BUNDLE_VERSION;
  exportedAt: string;
  sourceApp: 'replaylab-ai';
  run: AgentRun;
  steps: AgentStep[];
}
