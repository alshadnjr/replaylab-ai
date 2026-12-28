import type {
  AgentRun,
  AgentStep,
  ChatMessage,
  ModifiedToolStubSummary,
  ToolCall,
} from '@replaylab-ai/shared';

interface SampleFix {
  /** Shown when the edit is not one the sample knows about. */
  hint: string;
  matches: (instructions: string) => boolean;
  output: string;
}

// The samples run without a model, so they can only show answers that were written in
// advance. Each one belongs to a specific edit; any other edit gets no invented answer.
const SAMPLE_FIXES: Record<string, SampleFix> = {
  demo_refund_json_fail: {
    hint: 'add "Reply only with valid JSON" to the system message',
    matches: (text) => /\bjson\b/i.test(text),
    output: JSON.stringify(
      {
        orderId: 'ORD-9041',
        eligible: true,
        refundAmountUsd: 84.5,
        reason: 'Damaged item delivered within 14-day return window',
        currency: 'USD',
      },
      null,
      2
    ),
  },
  demo_triage_retry_loop: {
    hint: 'add "If a file is missing, stop and do not retry" to the system message',
    matches: (text) => /(do not|don't|never|stop)\b.*\b(retry|repeat|again|missing)|missing.*\bstop/i.test(text),
    output:
      'config.production.json does not exist, so I stopped instead of reading it again. Create it from config.example.json, then restart the service.',
  },
  demo_research_timeout: {
    hint: 'add "Work in small chunks" to the system message',
    matches: (text) => /\b(chunks?|batch(es)?|split|smaller|pieces)\b/i.test(text),
    output:
      'Processed the logs in 8 smaller chunks and merged the results into one table. No single request came near the time limit.',
  },
};

function instructionText(messages: ChatMessage[]): string {
  return messages
    .filter((m) => m.role === 'system' || m.role === 'user')
    .map((m) => m.content ?? '')
    .join('\n');
}

export interface SimulatedReplay {
  fixApplied: boolean;
  note: string;
  assistantText: string | null;
  toolCalls: ToolCall[];
  statusCode: number;
  errorMessage: string | null;
}

export function simulateSampleReplay(options: {
  run: AgentRun;
  step: AgentStep;
  messages: ChatMessage[];
  model: string;
  modifiedToolStubs: ModifiedToolStubSummary[];
}): SimulatedReplay {
  const { run, step, messages, model, modifiedToolStubs } = options;
  const recorded = {
    fixApplied: false,
    assistantText: step.assistantText,
    toolCalls: step.toolCalls,
    statusCode: step.statusCode,
    errorMessage: step.errorMessage,
  };

  if (modifiedToolStubs.length > 0) {
    return {
      ...recorded,
      note: 'No model ran, so this shows the recorded answer. Your changed tool output was put into the conversation; add an API key on your own computer to see how a model reacts to it.',
    };
  }

  const fix = SAMPLE_FIXES[run.id];
  const before = instructionText(step.requestBody?.messages ?? []);
  const after = instructionText(messages);
  if (fix && after !== before && fix.matches(after)) {
    return {
      fixApplied: true,
      note: 'Sample answer, written in advance for this edit. No model ran.',
      assistantText: fix.output,
      toolCalls: [],
      statusCode: 200,
      errorMessage: null,
    };
  }

  const changed = after !== before || model !== step.model;
  const reason = changed
    ? 'No model ran, so this sample cannot predict what your edit would do. It shows the recorded answer again.'
    : 'Nothing was changed, so the recorded answer is the same.';
  return { ...recorded, note: fix ? `${reason} To see a working fix, ${fix.hint}.` : reason };
}
