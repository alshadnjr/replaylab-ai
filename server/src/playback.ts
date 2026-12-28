import { spawn } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Request, type RequestHandler, type Response } from 'express';
import type {
  AgentRun,
  AgentStep,
  ChatMessage,
  RecordedToolStub,
  RecordedTurn,
  RegressionTestSpec,
  ToolCall,
} from '@replaylab-ai/shared';
import { redactPayload } from '@replaylab-ai/shared';
import type { ReplaylabConfig } from './config.js';
import { ReplaylabStore } from './db.js';
import { createProxyRouter } from './proxy.js';
import { normalizeResponsesInputToMessages, type ResponsesRequestBody } from './responses.js';

/** Ignores differences that carry no meaning, such as `content: ""` versus `content: null`. */
function messageKey(m: ChatMessage): string {
  return JSON.stringify([
    m.role,
    m.content || null,
    m.tool_call_id ?? null,
    (m.tool_calls ?? []).map((t) => [t.id, t.function?.name, t.function?.arguments]),
  ]);
}

function toolNamesOf(tools: unknown): string[] {
  if (!Array.isArray(tools)) return [];
  return (tools as Array<Record<string, unknown>>)
    .map((t) => String((t.function as Record<string, unknown> | undefined)?.name ?? t.name ?? t.type))
    .sort();
}

/**
 * Turns the recorded model calls into playback turns. When the user fixed the prompt before
 * saving, the fix is applied to the earlier turns too, because the fixed agent will send its
 * new prompt from the first call onward.
 */
export function buildRecordedTurns(options: {
  run: AgentRun;
  steps: AgentStep[];
  anchor: AgentStep;
  messages: ChatMessage[];
  model: string;
}): RecordedTurn[] {
  const { run, steps, anchor, messages, model } = options;
  const anchorMessages = anchor.requestBody?.messages ?? [];
  const isReplay = run.source === 'replay';
  let previous: string[] = [];

  return steps
    .filter((s) => s.kind !== 'tool_stub')
    .map((step) => {
      const expected = (step.requestBody?.messages ?? []).map((m, idx) => {
        const edited = messages[idx];
        const sameSlot = isReplay
          ? edited?.role === m.role
          : anchorMessages[idx] !== undefined && messageKey(anchorMessages[idx]) === messageKey(m);
        return sameSlot && edited ? edited : m;
      });
      const keys = expected.map(messageKey);
      let reuse = 0;
      while (reuse < keys.length && keys[reuse] === previous[reuse]) reuse += 1;
      previous = keys;
      return {
        model: isReplay || step.model === anchor.model ? model : step.model,
        toolNames: toolNamesOf(step.requestBody?.tools),
        reuse,
        messages: expected.slice(reuse),
        response: {
          statusCode: step.statusCode,
          assistantText: step.assistantText,
          toolCalls: step.toolCalls,
          promptTokens: step.promptTokens,
          completionTokens: step.completionTokens,
          errorMessage: step.errorMessage,
        },
      };
    });
}

function expandTurns(turns: RecordedTurn[]): Array<RecordedTurn & { full: ChatMessage[] }> {
  let previous: ChatMessage[] = [];
  return turns.map((turn) => {
    previous = [...previous.slice(0, turn.reuse), ...turn.messages];
    return { ...turn, full: previous };
  });
}

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

function shorten(text: string, start = 0): string {
  const part = clean(text).slice(start, start + 70);
  const end = start + part.length < clean(text).length ? '...' : '';
  return `"${start > 0 ? '...' : ''}${part}${end}"`;
}

/** Quotes both texts from just before the first difference, so the change is easy to see. */
function describeTextChange(before: string, after: string): string {
  const [a, b] = [clean(before), clean(after)];
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const start = i > 20 ? a.lastIndexOf(' ', i - 15) + 1 : 0;
  return `changed from ${shorten(before, start)} to ${shorten(after, start)}`;
}

function describeDifference(expected: ChatMessage[], actual: ChatMessage[]): string | null {
  for (let i = 0; i < Math.max(expected.length, actual.length); i += 1) {
    const want = expected[i];
    const got = actual[i];
    if (want && got && messageKey(want) === messageKey(got)) continue;
    if (!got) return `message ${i + 1} (${want.role}) is missing`;
    if (!want) return `unexpected extra ${got.role} message: ${shorten(got.content ?? '')}`;
    if (want.role !== got.role) return `message ${i + 1} is "${got.role}", expected "${want.role}"`;
    if ((want.content || null) !== (got.content || null)) {
      return `${want.role} message ${i + 1} ${describeTextChange(want.content ?? '', got.content ?? '')}`;
    }
    return `tool call details in message ${i + 1} (${want.role}) changed`;
  }
  return null;
}

function sendSse(res: Response, events: Array<Record<string, unknown>>, named: boolean): void {
  res.setHeader('Content-Type', 'text/event-stream');
  for (const event of events) {
    if (named) res.write(`event: ${String(event.type)}\n`);
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
  if (!named) res.write('data: [DONE]\n\n');
  res.end();
}

function sendChatTurn(res: Response, turn: RecordedTurn, id: string, stream: boolean): void {
  const { assistantText, toolCalls, promptTokens, completionTokens } = turn.response;
  const base = { id, created: Math.floor(Date.now() / 1000), model: turn.model };
  const finish = toolCalls.length > 0 ? 'tool_calls' : 'stop';
  const usage = {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens,
  };
  const calls = toolCalls.length > 0 ? { tool_calls: toolCalls } : {};
  if (!stream) {
    res.json({
      ...base,
      object: 'chat.completion',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: assistantText, ...calls },
          finish_reason: finish,
        },
      ],
      usage,
    });
    return;
  }
  const chunk = { ...base, object: 'chat.completion.chunk' };
  const delta = {
    role: 'assistant',
    content: assistantText,
    ...(toolCalls.length > 0
      ? { tool_calls: toolCalls.map((t, index) => ({ index, ...t })) }
      : {}),
  };
  sendSse(
    res,
    [
      { ...chunk, choices: [{ index: 0, delta, finish_reason: null }] },
      { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: finish }] },
      { ...chunk, choices: [], usage },
    ],
    false
  );
}

function sendResponsesTurn(res: Response, turn: RecordedTurn, id: string, stream: boolean): void {
  const { assistantText, toolCalls, promptTokens, completionTokens } = turn.response;
  const output: Array<Record<string, unknown>> = [];
  if (assistantText) {
    output.push({
      type: 'message',
      id: `msg_${id}`,
      status: 'completed',
      role: 'assistant',
      content: [{ type: 'output_text', text: assistantText, annotations: [] }],
    });
  }
  for (const [i, call] of toolCalls.entries()) {
    output.push({
      type: 'function_call',
      id: `fc_${id}_${i}`,
      status: 'completed',
      call_id: call.id,
      name: call.function.name,
      arguments: call.function.arguments,
    });
  }
  const response = {
    id,
    object: 'response',
    created_at: Math.floor(Date.now() / 1000),
    status: 'completed',
    model: turn.model,
    output,
    usage: {
      input_tokens: promptTokens,
      output_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
  if (!stream) {
    res.json(response);
    return;
  }

  const events: Array<Record<string, unknown>> = [
    { type: 'response.created', response: { ...response, status: 'in_progress', output: [] } },
  ];
  for (const [index, item] of output.entries()) {
    const at = { output_index: index, item_id: item.id };
    if (item.type === 'message') {
      const part = { type: 'output_text', text: assistantText, annotations: [] };
      const inPart = { ...at, content_index: 0 };
      events.push(
        {
          type: 'response.output_item.added',
          output_index: index,
          item: { ...item, status: 'in_progress', content: [] },
        },
        { type: 'response.content_part.added', ...inPart, part: { ...part, text: '' } },
        { type: 'response.output_text.delta', ...inPart, delta: assistantText },
        { type: 'response.output_text.done', ...inPart, text: assistantText },
        { type: 'response.content_part.done', ...inPart, part }
      );
    } else {
      events.push(
        {
          type: 'response.output_item.added',
          output_index: index,
          item: { ...item, status: 'in_progress', arguments: '' },
        },
        { type: 'response.function_call_arguments.delta', ...at, delta: item.arguments },
        { type: 'response.function_call_arguments.done', ...at, arguments: item.arguments }
      );
    }
    events.push({ type: 'response.output_item.done', output_index: index, item });
  }
  events.push({ type: 'response.completed', response });
  sendSse(
    res,
    events.map((e, i) => ({ ...e, sequence_number: i })),
    true
  );
}

interface Playback {
  handler: RequestHandler;
  problems: string[];
  served: RecordedTurn[];
}

function createPlayback(turns: RecordedTurn[], allowPromptChanges: boolean): Playback {
  const waiting = expandTurns(turns).map((turn, idx) => ({ turn, idx }));
  const problems: string[] = [];
  const served: RecordedTurn[] = [];

  const handler: RequestHandler = (req: Request, res: Response) => {
    const isResponses = req.path === '/responses';
    if (req.method !== 'POST' || (!isResponses && req.path !== '/chat/completions')) {
      res.status(404).json({ error: { message: `No recording for ${req.method} ${req.path}` } });
      return;
    }
    const body = redactPayload((req.body ?? {}) as ResponsesRequestBody & { messages?: unknown });
    const messages = isResponses
      ? normalizeResponsesInputToMessages(body)
      : ((Array.isArray(body.messages) ? body.messages : []) as ChatMessage[]);

    // Parallel calls may arrive in any order, so look for the matching recording first.
    const exact = waiting.findIndex(
      (w) => w.turn.model === body.model && describeDifference(w.turn.full, messages) === null
    );
    const [next] = waiting.splice(Math.max(exact, 0), 1);
    if (!next) {
      problems.push(`The agent made an extra model call after the ${turns.length} recorded`);
      // 400 is not retried by the OpenAI SDKs, so the agent stops quickly.
      res.status(400).json({
        error: { message: 'Replaylab: no recorded reply is left', type: 'replaylab_playback' },
      });
      return;
    }

    const { turn, idx } = next;
    const label = `Model call ${idx + 1}`;
    if (!allowPromptChanges) {
      if (turn.model !== body.model) {
        problems.push(`${label}: model changed from "${turn.model}" to "${String(body.model)}"`);
      }
      const difference = describeDifference(turn.full, messages);
      if (difference) problems.push(`${label}: ${difference}`);
      const toolNames = toolNamesOf(body.tools);
      if (toolNames.join() !== turn.toolNames.join()) {
        problems.push(
          `${label}: tools changed from [${turn.toolNames.join(', ')}] to [${toolNames.join(', ')}]`
        );
      }
    }

    served.push(turn);
    if (turn.response.statusCode >= 400) {
      res.status(turn.response.statusCode).json({
        error: { message: turn.response.errorMessage ?? 'Recorded error', type: 'replaylab_playback' },
      });
      return;
    }
    const send = isResponses ? sendResponsesTurn : sendChatTurn;
    send(res, turn, `replaylab_${idx + 1}`, Boolean(body.stream));
  };

  return { handler, problems, served };
}

/** Lets an agent under test fetch recorded tool results instead of running real tools. */
function recordedToolHandler(stubs: RecordedToolStub[]): RequestHandler {
  return (req, res) => {
    const name = String(req.params.name);
    const args = JSON.stringify(req.body ?? {});
    const sameArgs = (s: RecordedToolStub): boolean => {
      try {
        return JSON.stringify(JSON.parse(s.callArguments ?? '')) === args;
      } catch {
        return false;
      }
    };
    const named = stubs.filter((s) => s.toolName === name);
    const stub = named.find(sameArgs) ?? named[0];
    if (!stub) {
      res.status(404).json({ error: `No recorded output for tool "${name}"` });
      return;
    }
    res.type('text/plain').send(stub.output);
  };
}

function runCommand(
  command: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<{ exitCode: number | null; timedOut: boolean; output: string }> {
  return new Promise((resolve) => {
    const ownGroup = process.platform !== 'win32';
    const child = spawn(command, { shell: true, env, detached: ownGroup, stdio: 'pipe' });
    child.stdin.end();
    let output = '';
    let timedOut = false;
    const collect = (chunk: Buffer): void => {
      output = (output + chunk.toString('utf8')).slice(-4000);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        // The shell starts the agent as its own child, so stop the whole group.
        if (ownGroup && child.pid) process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        // It ended by itself just before the limit.
      }
    }, timeoutMs);
    const finish = (exitCode: number | null): void => {
      clearTimeout(timer);
      resolve({ exitCode, timedOut, output });
    };
    child.on('error', (err) => {
      output += err.message;
      finish(1);
    });
    child.on('close', finish);
  });
}

export interface AgentRunResult {
  problems: string[];
  /** Null when the agent never got a model reply. */
  reply: {
    statusCode: number;
    assistantText: string | null;
    toolCalls: ToolCall[];
    latencyMs: number;
    totalTokens: number;
    errorMessage: string | null;
  } | null;
  commandOutput: string;
}

/**
 * Runs the user's real agent. By default the model's side is played back from the recording,
 * so the check is free, repeatable, and fails when the agent behaves differently. With
 * `live`, the agent talks to the real model through the normal recording proxy instead.
 */
export async function runAgentAgainstSpec(
  spec: RegressionTestSpec,
  options: {
    command: string;
    live: boolean;
    config: ReplaylabConfig;
    timeoutMs?: number;
    allowPromptChanges?: boolean;
  }
): Promise<AgentRunResult> {
  const turns = spec.recordedTurns ?? [];
  if (!options.live && turns.length === 0) {
    return {
      problems: ['This test has no recorded model calls. Save it again from its run, or use --live.'],
      reply: null,
      commandOutput: '',
    };
  }

  const playback = createPlayback(turns, Boolean(options.allowPromptChanges));
  const store = new ReplaylabStore(':memory:');
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.post('/tools/:name', recordedToolHandler(spec.recordedToolStubs));
  app.use('/v1', options.live ? createProxyRouter(store, options.config) : playback.handler);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const timeoutMs = options.timeoutMs ?? 120_000;
    const { exitCode, timedOut, output } = await runCommand(
      options.command,
      {
        ...process.env,
        OPENAI_BASE_URL: `${origin}/v1`,
        // Most SDKs refuse to start without a key, and playback never uses it.
        OPENAI_API_KEY: options.live
          ? process.env.OPENAI_API_KEY || options.config.upstreamApiKey
          : 'replaylab-playback',
        REPLAYLAB_TEST: spec.slug,
        REPLAYLAB_TEST_INPUT:
          spec.requestMessages.find((m) => m.role === 'user')?.content ?? '',
        REPLAYLAB_TOOLS_URL: `${origin}/tools`,
      },
      timeoutMs
    );

    const steps = store
      .listRuns()
      .flatMap((r) => store.getStepsForRun(r.id))
      .filter((s) => s.kind !== 'tool_stub')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const replies = options.live
      ? steps
      : playback.served.map((t) => ({
          ...t.response,
          latencyMs: 0,
          totalTokens: t.response.promptTokens + t.response.completionTokens,
        }));

    const problems = [...playback.problems];
    if (timedOut) problems.push(`The agent did not finish within ${timeoutMs / 1000} seconds`);
    else if (exitCode !== 0) problems.push(`The agent command failed with exit code ${exitCode}`);
    if (replies.length === 0) {
      problems.push('The agent never called the model. Make sure it reads OPENAI_BASE_URL.');
    } else if (!options.live && replies.length < turns.length) {
      problems.push(`The agent made ${replies.length} of ${turns.length} recorded model calls`);
    }

    const last = replies[replies.length - 1];
    return {
      problems,
      reply: last
        ? {
            statusCode: last.statusCode,
            assistantText: last.assistantText,
            toolCalls: replies.flatMap((r) => r.toolCalls),
            latencyMs: replies.reduce((sum, r) => sum + r.latencyMs, 0),
            totalTokens: replies.reduce((sum, r) => sum + r.totalTokens, 0),
            errorMessage: last.errorMessage,
          }
        : null,
      commandOutput: output,
    };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    store.close();
  }
}
