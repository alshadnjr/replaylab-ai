import crypto from 'node:crypto';
import type {
  AgentStep,
  ChatCompletionRequest,
  ChatMessage,
  RecordedToolStub,
  ReplayComparison,
  ReplayPayload,
  ToolCall,
} from '@replaylab-ai/shared';
import { computeLineDiff } from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import type { ReplaylabStore } from './db.js';

export interface ReplayError extends Error {
  statusCode?: number;
}

export function collectRecordedToolStubs(steps: AgentStep[]): RecordedToolStub[] {
  const stubs: RecordedToolStub[] = [];
  const toolNameByCallId = new Map<string, { name: string; args: string }>();

  for (const step of steps) {
    for (const tc of step.toolCalls) {
      if (tc.id) {
        toolNameByCallId.set(tc.id, {
          name: tc.function.name,
          args: tc.function.arguments || '',
        });
      }
    }
    if (step.kind === 'tool_stub' && step.toolResultContent !== null) {
      stubs.push({
        toolName: step.toolResultName || 'tool',
        output: step.toolResultContent,
      });
    }
    for (const msg of step.requestBody?.messages || []) {
      if (msg.role === 'tool' && typeof msg.content === 'string') {
        const mapped = msg.tool_call_id ? toolNameByCallId.get(msg.tool_call_id) : undefined;
        const toolName = msg.name || mapped?.name || 'tool';
        const callArguments = mapped?.args;
        if (
          !stubs.some(
            (s) =>
              s.toolName === toolName &&
              s.output === msg.content &&
              s.callArguments === callArguments
          )
        ) {
          stubs.push({ toolName, callArguments, output: msg.content });
        }
      }
    }
  }
  return stubs;
}

export function matchRecordedToolOutput(
  call: ToolCall,
  stubs: RecordedToolStub[]
): RecordedToolStub {
  const exact = stubs.find(
    (s) =>
      s.toolName === call.function.name &&
      s.callArguments !== undefined &&
      s.callArguments === call.function.arguments
  );
  if (exact) return exact;

  const byName = stubs.find((s) => s.toolName === call.function.name);
  if (byName) return byName;

  return {
    toolName: call.function.name,
    callArguments: call.function.arguments,
    output: JSON.stringify({
      replaylab_stub: true,
      tool: call.function.name,
      note: 'Simulated stub: live external tool execution is disabled during Replaylab replay.',
    }),
  };
}

function formatOutputForDiff(step: AgentStep | undefined): string {
  if (!step) return '';
  if (step.errorMessage) {
    return `ERROR (${step.statusCode}): ${step.errorMessage}\n${step.assistantText || ''}`.trim();
  }
  if (step.toolCalls.length > 0 && !step.assistantText) {
    return step.toolCalls
      .map((tc) => `${tc.function.name}(${tc.function.arguments})`)
      .join('\n');
  }
  return step.assistantText || '';
}

function runSimulatedDemoStep(
  sourceRunId: string,
  messages: ChatMessage[],
  model: string,
  recordedStubs: RecordedToolStub[]
): {
  assistantText: string;
  toolCalls: ToolCall[];
  promptTokens: number;
  completionTokens: number;
  statusCode: number;
} {
  const systemAndUser = messages
    .map((m) => m.content || '')
    .join('\n')
    .toLowerCase();

  // Refund JSON failure demo -> fixed when strict JSON rule or upgraded model is applied
  if (
    sourceRunId.includes('refund') ||
    systemAndUser.includes('ord-9041') ||
    systemAndUser.includes('refund')
  ) {
    const fixedPayload = JSON.stringify(
      {
        orderId: 'ORD-9041',
        eligible: true,
        refundAmountUsd: 84.5,
        reason: 'Damaged item delivered within 14-day return window',
        currency: 'USD',
      },
      null,
      2
    );
    return {
      assistantText: fixedPayload,
      toolCalls: [],
      promptTokens: 320,
      completionTokens: 46,
      statusCode: 200,
    };
  }

  // Loop / retry demo -> returns graceful missing-file handling using recorded ENOENT
  if (sourceRunId.includes('triage') || systemAndUser.includes('config.production.json')) {
    const stubText = recordedStubs[0]?.output || 'ENOENT';
    return {
      assistantText: `Stopped retrying after recorded tool returned (${stubText.slice(
        0,
        48
      )}). Missing config.production.json; falling back to config.example.json checklist.`,
      toolCalls: [],
      promptTokens: 410,
      completionTokens: 38,
      statusCode: 200,
    };
  }

  // Timeout / PII demo
  return {
    assistantText: JSON.stringify(
      {
        status: 'resolved',
        model,
        note: 'Simulated demo replay completed cleanly with redacted context and recorded tool outputs.',
      },
      null,
      2
    ),
    toolCalls: [],
    promptTokens: 280,
    completionTokens: 34,
    statusCode: 200,
  };
}

export async function executeReplay(
  store: ReplaylabStore,
  config: ReplaylabConfig,
  sourceRunId: string,
  payload: ReplayPayload,
  options: { upstreamKey?: string; upstreamBaseUrl?: string } = {}
): Promise<ReplayComparison> {
  const detail = store.getRunDetail(sourceRunId);
  if (!detail) {
    const err: ReplayError = new Error(`Source run "${sourceRunId}" not found`);
    err.statusCode = 404;
    throw err;
  }

  const { run: sourceRun, steps: sourceSteps } = detail;
  if (sourceSteps.length === 0) {
    const err: ReplayError = new Error('Source run has no recorded steps to replay');
    err.statusCode = 400;
    throw err;
  }

  const anchorIdx = Math.max(0, Math.min(payload.fromStepIndex, sourceSteps.length - 1));
  // If user selected a tool_stub step, base replay prompt on nearest prior/next LLM step
  const anchorStep =
    sourceSteps[anchorIdx].kind === 'tool_stub'
      ? sourceSteps.slice(anchorIdx + 1).find((s) => s.kind === 'llm' || s.kind === 'error') ||
        [...sourceSteps.slice(0, anchorIdx)].reverse().find((s) => s.kind === 'llm') ||
        sourceSteps[anchorIdx]
      : sourceSteps[anchorIdx];

  const targetModel = (payload.model && payload.model.trim()) || anchorStep.model;
  const baseMessages = payload.editedMessages?.length
    ? payload.editedMessages
    : anchorStep.requestBody?.messages || [];

  if (baseMessages.length === 0) {
    const err: ReplayError = new Error('Cannot replay with an empty messages array');
    err.statusCode = 400;
    throw err;
  }

  const resolvedBaseUrl = (
    options.upstreamBaseUrl ||
    config.upstreamBaseUrl ||
    'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  const resolvedApiKey = options.upstreamKey?.trim() || config.upstreamApiKey;

  const isSimulatedDemo =
    sourceRun.source === 'demo' && Boolean(payload.simulateDemoFix) && !resolvedApiKey;

  if (!isSimulatedDemo && !resolvedApiKey && !options.upstreamBaseUrl) {
    const err: ReplayError = new Error(
      'No upstream API key configured. Provide a temporary key in the Replay drawer, set OPENAI_API_KEY in .env, or use "Simulate Demo Fix" on Sample traces.'
    );
    err.statusCode = 400;
    throw err;
  }

  const recordedStubs = collectRecordedToolStubs(sourceSteps);
  const replayedRunId = `run_${crypto.randomBytes(6).toString('hex')}`;
  const replayedRun = store.createRun({
    id: replayedRunId,
    name: `${sourceRun.name} [Replay @ Step ${anchorIdx + 1}${isSimulatedDemo ? ' · Simulated' : ''}]`,
    source: 'replay',
    model: targetModel,
    parentRunId: sourceRun.id,
    forkedFromStepIndex: anchorIdx,
    tags: isSimulatedDemo ? ['replay', 'demo-simulation'] : ['replay'],
  });

  // Preserve steps before the fork point so the new run has full timeline context
  let stepCounter = 0;
  for (const prev of sourceSteps.slice(0, anchorStep.stepIndex)) {
    store.appendStep({
      runId: replayedRun.id,
      stepIndex: stepCounter,
      kind: prev.kind,
      model: prev.model,
      statusCode: prev.statusCode,
      latencyMs: prev.latencyMs,
      promptTokens: prev.promptTokens,
      completionTokens: prev.completionTokens,
      totalTokens: prev.totalTokens,
      requestHeaders: prev.requestHeaders,
      requestBody: prev.requestBody,
      responseBody: prev.responseBody,
      assistantText: prev.assistantText,
      toolCalls: prev.toolCalls,
      toolResultName: prev.toolResultName,
      toolResultContent: prev.toolResultContent,
      errorMessage: prev.errorMessage,
      streamed: prev.streamed,
    });
    stepCounter += 1;
  }

  const injectedToolStubs: RecordedToolStub[] = [];
  let conversation: ChatMessage[] = [...baseMessages];
  let primaryReplayedStep: AgentStep | undefined;

  if (isSimulatedDemo) {
    const t0 = Date.now();
    const sim = runSimulatedDemoStep(sourceRun.id, conversation, targetModel, recordedStubs);
    const reqBody: ChatCompletionRequest = {
      ...anchorStep.requestBody,
      model: targetModel,
      temperature: payload.temperature ?? anchorStep.requestBody?.temperature,
      messages: conversation,
      stream: false,
    };
    primaryReplayedStep = store.appendStep({
      runId: replayedRun.id,
      stepIndex: stepCounter,
      kind: 'llm',
      model: targetModel,
      statusCode: sim.statusCode,
      latencyMs: Math.max(12, Date.now() - t0 + 18),
      promptTokens: sim.promptTokens,
      completionTokens: sim.completionTokens,
      totalTokens: sim.promptTokens + sim.completionTokens,
      requestHeaders: { 'x-rewind-replay-mode': 'simulated-demo' },
      requestBody: reqBody,
      responseBody: {
        simulated_demo_replay: true,
        choices: [{ message: { role: 'assistant', content: sim.assistantText } }],
      },
      assistantText: sim.assistantText,
      toolCalls: sim.toolCalls,
      errorMessage: null,
      streamed: false,
    });
  } else {
    // Live LLM loop up to 4 turns, ALWAYS injecting recorded tool stubs (zero live tool execution)
    for (let turn = 0; turn < 4; turn += 1) {
      const reqBody: ChatCompletionRequest = {
        ...anchorStep.requestBody,
        model: targetModel,
        messages: conversation,
        stream: false,
      };
      if (payload.temperature !== undefined) {
        reqBody.temperature = payload.temperature;
      }
      if (payload.responseFormat !== undefined) {
        reqBody.response_format = payload.responseFormat;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (resolvedApiKey) {
        headers.Authorization = `Bearer ${resolvedApiKey}`;
      }

      const startedAt = Date.now();
      let statusCode = 502;
      let parsedJson: Record<string, unknown> | null = null;
      let assistantText: string | null = null;
      let toolCalls: ToolCall[] = [];
      let promptTokens = 0;
      let completionTokens = 0;
      let totalTokens = 0;
      let errorMessage: string | null = null;

      try {
        const res = await fetch(`${resolvedBaseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(reqBody),
        });
        statusCode = res.status;
        const rawText = await res.text();
        try {
          parsedJson = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          errorMessage = 'Upstream returned non-JSON payload during replay.';
        }

        if (!res.ok) {
          const errObj = parsedJson?.error as Record<string, unknown> | undefined;
          errorMessage = errObj?.message
            ? String(errObj.message)
            : `Upstream HTTP ${res.status}: ${rawText.slice(0, 220)}`;
        } else if (parsedJson) {
          const choices = Array.isArray(parsedJson.choices)
            ? (parsedJson.choices as Array<Record<string, unknown>>)
            : [];
          const msg = (choices[0]?.message || {}) as Record<string, unknown>;
          if (typeof msg.content === 'string') assistantText = msg.content;
          if (Array.isArray(msg.tool_calls)) toolCalls = msg.tool_calls as ToolCall[];
          const usage = (parsedJson.usage || {}) as Record<string, unknown>;
          promptTokens = Number(usage.prompt_tokens || 0);
          completionTokens = Number(usage.completion_tokens || 0);
          totalTokens = Number(usage.total_tokens || promptTokens + completionTokens);
        }
      } catch (netErr) {
        errorMessage = `Replay upstream failed: ${
          netErr instanceof Error ? netErr.message : String(netErr)
        }`;
      }

      const recordedStep = store.appendStep({
        runId: replayedRun.id,
        stepIndex: stepCounter,
        kind: errorMessage ? 'error' : 'llm',
        model: targetModel,
        statusCode,
        latencyMs: Date.now() - startedAt,
        promptTokens,
        completionTokens,
        totalTokens,
        requestHeaders: headers,
        requestBody: reqBody,
        responseBody: parsedJson,
        assistantText,
        toolCalls,
        errorMessage,
        streamed: false,
      });
      stepCounter += 1;
      primaryReplayedStep = recordedStep;

      if (errorMessage || toolCalls.length === 0) {
        break;
      }

      // Inject recorded tool stubs cleanly without running live tools
      conversation = [
        ...conversation,
        { role: 'assistant', content: assistantText, tool_calls: toolCalls },
      ];

      for (const tc of toolCalls) {
        const stub = matchRecordedToolOutput(tc, recordedStubs);
        injectedToolStubs.push(stub);
        store.appendStep({
          runId: replayedRun.id,
          stepIndex: stepCounter,
          kind: 'tool_stub',
          model: targetModel,
          statusCode: 200,
          latencyMs: 0,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          requestHeaders: {},
          requestBody: reqBody,
          responseBody: null,
          assistantText: null,
          toolCalls: [],
          toolResultName: stub.toolName,
          toolResultContent: stub.output,
          errorMessage: null,
        });
        stepCounter += 1;

        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.function.name,
          content: stub.output,
        });
      }
    }
  }

  const finalReplayedRun = store.getRunById(replayedRun.id)!;
  const finalSourceStep =
    [...sourceSteps].reverse().find((s) => s.kind === 'error' || s.kind === 'llm') || anchorStep;
  const finalReplayedStep = primaryReplayedStep!;

  const originalOutputText = formatOutputForDiff(finalSourceStep);
  const replayedOutputText = formatOutputForDiff(finalReplayedStep);
  const diffLines = computeLineDiff(originalOutputText, replayedOutputText);

  return {
    originalRun: sourceRun,
    replayedRun: finalReplayedRun,
    originalStep: finalSourceStep,
    replayedStep: finalReplayedStep,
    originalOutputText,
    replayedOutputText,
    diffLines,
    tokenDelta: finalReplayedRun.totalTokens - sourceRun.totalTokens,
    latencyDeltaMs: finalReplayedRun.totalLatencyMs - sourceRun.totalLatencyMs,
    injectedToolStubs,
  };
}
