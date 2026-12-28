import type { ChatMessage, ToolCall } from '@replaylab-ai/shared';

export interface ResponsesRequestBody {
  model: string;
  input: string | Array<Record<string, unknown>>;
  instructions?: string;
  stream?: boolean;
  temperature?: number;
  max_output_tokens?: number;
  tools?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface ResponsesStreamAccumulator {
  assistantText: string;
  toolCallsByKey: Map<string, ToolCall>;
  outputIndexToKey: Map<number, string>;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  streamError: string | null;
  currentEvent: string | null;
}

function extractContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const part of content) {
    if (typeof part === 'string') {
      parts.push(part);
    } else if (part && typeof part === 'object') {
      const obj = part as Record<string, unknown>;
      if (typeof obj.text === 'string') {
        parts.push(obj.text);
      }
    }
  }
  return parts.join('\n');
}

/**
 * Converts OpenAI Responses API `input` (+ optional `instructions`) into
 * normalized `ChatMessage[]` so run naming, continuation matching, and replay
 * work consistently across `/v1/chat/completions` and `/v1/responses`.
 */
export function normalizeResponsesInputToMessages(body: ResponsesRequestBody): ChatMessage[] {
  const messages: ChatMessage[] = [];
  if (typeof body.instructions === 'string' && body.instructions.trim()) {
    messages.push({ role: 'system', content: body.instructions });
  }

  if (typeof body.input === 'string') {
    messages.push({ role: 'user', content: body.input });
    return messages;
  }

  if (!Array.isArray(body.input)) {
    return messages;
  }

  for (const rawItem of body.input) {
    if (typeof rawItem === 'string') {
      messages.push({ role: 'user', content: rawItem });
      continue;
    }
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const itemType = typeof item.type === 'string' ? item.type : '';
    // Reasoning items carry no readable message; they are not something the user said.
    if (itemType === 'reasoning') continue;

    if (itemType === 'function_call') {
      const callId = String(item.call_id || item.id || `call_${messages.length}`);
      const name = String(item.name || 'tool');
      const args =
        typeof item.arguments === 'string'
          ? item.arguments
          : JSON.stringify(item.arguments ?? {});
      messages.push({
        role: 'assistant',
        content: null,
        tool_calls: [{ id: callId, type: 'function', function: { name, arguments: args } }],
      });
      continue;
    }

    if (itemType === 'function_call_output') {
      const callId = typeof item.call_id === 'string' ? item.call_id : undefined;
      const name = typeof item.name === 'string' ? item.name : undefined;
      const output =
        typeof item.output === 'string' ? item.output : JSON.stringify(item.output ?? '');
      messages.push({
        role: 'tool',
        tool_call_id: callId,
        name,
        content: output,
      });
      continue;
    }

    const rawRole = typeof item.role === 'string' ? item.role : 'user';
    const role: ChatMessage['role'] =
      rawRole === 'developer' || rawRole === 'system'
        ? 'system'
        : rawRole === 'assistant'
          ? 'assistant'
          : rawRole === 'tool'
            ? 'tool'
            : 'user';

    const text = extractContentText(item.content ?? item.text);
    messages.push({
      role,
      content: text,
      ...(typeof item.name === 'string' ? { name: item.name } : {}),
    });
  }

  return messages;
}

export function extractResponsesUsage(usageRaw: unknown): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
} {
  if (!usageRaw || typeof usageRaw !== 'object') {
    return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  }
  const usage = usageRaw as Record<string, unknown>;
  const promptTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0) || 0;
  const completionTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0) || 0;
  const totalTokens =
    Number(usage.total_tokens ?? promptTokens + completionTokens) ||
    promptTokens + completionTokens;
  return { promptTokens, completionTokens, totalTokens };
}

export function extractResponsesOutput(parsedJson: Record<string, unknown>): {
  assistantText: string | null;
  toolCalls: ToolCall[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
} {
  const textParts: string[] = [];
  const toolCalls: ToolCall[] = [];

  if (Array.isArray(parsedJson.output)) {
    for (const rawItem of parsedJson.output as Array<Record<string, unknown>>) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      if (rawItem.type === 'function_call') {
        const args =
          typeof rawItem.arguments === 'string'
            ? rawItem.arguments
            : JSON.stringify(rawItem.arguments ?? {});
        toolCalls.push({
          id: String(rawItem.call_id || rawItem.id || `call_${toolCalls.length}`),
          type: 'function',
          function: {
            name: String(rawItem.name || ''),
            arguments: args,
          },
        });
      } else if (rawItem.type === 'message' || Array.isArray(rawItem.content)) {
        const extracted = extractContentText(rawItem.content);
        if (extracted) textParts.push(extracted);
      } else if (rawItem.type === 'output_text' && typeof rawItem.text === 'string') {
        textParts.push(rawItem.text);
      }
    }
  }

  if (textParts.length === 0 && typeof parsedJson.output_text === 'string' && parsedJson.output_text) {
    textParts.push(parsedJson.output_text);
  }

  const { promptTokens, completionTokens, totalTokens } = extractResponsesUsage(parsedJson.usage);
  const combined = textParts.join('\n').trim();
  return {
    assistantText: combined ? textParts.join('\n') : null,
    toolCalls,
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

export function createResponsesStreamAccumulator(): ResponsesStreamAccumulator {
  return {
    assistantText: '',
    toolCallsByKey: new Map(),
    outputIndexToKey: new Map(),
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    streamError: null,
    currentEvent: null,
  };
}

export function accumulateResponsesSseLine(line: string, acc: ResponsesStreamAccumulator): void {
  const trimmed = line.trim();
  if (!trimmed) {
    acc.currentEvent = null;
    return;
  }
  if (trimmed.startsWith('event:')) {
    acc.currentEvent = trimmed.slice(6).trim();
    return;
  }
  if (!trimmed.startsWith('data:')) return;

  const payload = trimmed.slice(5).trim();
  if (!payload || payload === '[DONE]') return;

  try {
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    const eventType =
      (typeof parsed.type === 'string' && parsed.type) || acc.currentEvent || '';

    if (eventType === 'error' || eventType === 'response.failed') {
      const respErr = (parsed.response as Record<string, unknown> | undefined)?.error as
        | Record<string, unknown>
        | undefined;
      const errObj = (parsed.error as Record<string, unknown> | undefined) || respErr;
      acc.streamError = String(
        errObj?.message || parsed.message || 'Upstream Responses stream failed'
      );
      return;
    }

    if (parsed.error && typeof parsed.error === 'object') {
      const errObj = parsed.error as Record<string, unknown>;
      acc.streamError = String(errObj.message || 'Upstream stream error');
      return;
    }

    if (eventType === 'response.output_text.delta' && typeof parsed.delta === 'string') {
      acc.assistantText += parsed.delta;
      return;
    }

    if (
      eventType === 'response.output_text.done' &&
      !acc.assistantText &&
      typeof parsed.text === 'string'
    ) {
      acc.assistantText = parsed.text;
      return;
    }

    if (eventType === 'response.output_item.added' && parsed.item && typeof parsed.item === 'object') {
      const item = parsed.item as Record<string, unknown>;
      if (item.type === 'function_call') {
        const outputIdx = typeof parsed.output_index === 'number' ? parsed.output_index : 0;
        const key = String(item.id || item.call_id || `idx_${outputIdx}`);
        acc.outputIndexToKey.set(outputIdx, key);
        acc.toolCallsByKey.set(key, {
          id: String(item.call_id || item.id || `call_${outputIdx}`),
          type: 'function',
          function: {
            name: typeof item.name === 'string' ? item.name : '',
            arguments: typeof item.arguments === 'string' ? item.arguments : '',
          },
        });
      }
      return;
    }

    if (eventType === 'response.function_call_arguments.delta' && typeof parsed.delta === 'string') {
      const outputIdx = typeof parsed.output_index === 'number' ? parsed.output_index : 0;
      const key =
        (typeof parsed.item_id === 'string' && parsed.item_id) ||
        acc.outputIndexToKey.get(outputIdx) ||
        `idx_${outputIdx}`;
      const existing = acc.toolCallsByKey.get(key) || {
        id: String(parsed.call_id || parsed.item_id || `call_${outputIdx}`),
        type: 'function' as const,
        function: { name: '', arguments: '' },
      };
      existing.function.arguments += parsed.delta;
      acc.toolCallsByKey.set(key, existing);
      return;
    }

    if (eventType === 'response.function_call_arguments.done') {
      const outputIdx = typeof parsed.output_index === 'number' ? parsed.output_index : 0;
      const key =
        (typeof parsed.item_id === 'string' && parsed.item_id) ||
        acc.outputIndexToKey.get(outputIdx) ||
        `idx_${outputIdx}`;
      const existing = acc.toolCallsByKey.get(key) || {
        id: String(parsed.call_id || parsed.item_id || `call_${outputIdx}`),
        type: 'function' as const,
        function: { name: '', arguments: '' },
      };
      if (typeof parsed.name === 'string' && parsed.name) {
        existing.function.name = parsed.name;
      }
      if (typeof parsed.arguments === 'string' && !existing.function.arguments) {
        existing.function.arguments = parsed.arguments;
      }
      acc.toolCallsByKey.set(key, existing);
      return;
    }

    if (eventType === 'response.output_item.done' && parsed.item && typeof parsed.item === 'object') {
      const item = parsed.item as Record<string, unknown>;
      if (item.type === 'function_call') {
        const outputIdx = typeof parsed.output_index === 'number' ? parsed.output_index : 0;
        const key = String(item.id || item.call_id || acc.outputIndexToKey.get(outputIdx) || `idx_${outputIdx}`);
        const existing = acc.toolCallsByKey.get(key);
        acc.toolCallsByKey.set(key, {
          id: String(item.call_id || item.id || existing?.id || `call_${outputIdx}`),
          type: 'function',
          function: {
            name: String(item.name || existing?.function.name || ''),
            arguments:
              existing?.function.arguments ||
              (typeof item.arguments === 'string'
                ? item.arguments
                : JSON.stringify(item.arguments ?? {})),
          },
        });
      }
      return;
    }

    if (eventType === 'response.completed' && parsed.response && typeof parsed.response === 'object') {
      const respObj = parsed.response as Record<string, unknown>;
      const extracted = extractResponsesOutput(respObj);
      acc.promptTokens = extracted.promptTokens;
      acc.completionTokens = extracted.completionTokens;
      acc.totalTokens = extracted.totalTokens;
      if (!acc.assistantText && extracted.assistantText) {
        acc.assistantText = extracted.assistantText;
      }
      if (acc.toolCallsByKey.size === 0 && extracted.toolCalls.length > 0) {
        for (const tc of extracted.toolCalls) {
          acc.toolCallsByKey.set(tc.id, tc);
        }
      }
      return;
    }

    if (parsed.usage) {
      const usage = extractResponsesUsage(parsed.usage);
      acc.promptTokens = usage.promptTokens;
      acc.completionTokens = usage.completionTokens;
      acc.totalTokens = usage.totalTokens;
    }
  } catch {
    // Partial SSE JSON fragments across chunk boundaries are ignored until complete
  }
}
