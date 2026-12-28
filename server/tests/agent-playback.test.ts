import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { RegressionTestSpec } from '@replaylab-ai/shared';
import { runCli } from '../src/cli.js';
import { createTestSpecFromRun, exportTestSpecToDisk, runRegressionSpec } from '../src/regression.js';
import { chatReply, postJson, startFakeModel, startReplaylab, testConfig } from './helpers.js';

const TOOL_CALLS = [
  { id: 'call_1', type: 'function', function: { name: 'lookup_order', arguments: '{"id":"A1"}' } },
];

// A real two-turn agent in its own process. BREAK_* switches imitate bugs a developer could add.
const AGENT = `
const responses = process.env.AGENT_API === 'responses';
const stream = process.env.AGENT_STREAM === '1';
const tools = responses
  ? [{ type: 'function', name: 'lookup_order', parameters: {} }]
  : [{ type: 'function', function: { name: 'lookup_order', parameters: {} } }];
const system = process.env.BREAK_PROMPT ? 'Reply with a poem.' : 'Reply only with JSON.';
let messages = [{ role: 'system', content: system }, { role: 'user', content: 'Refund A1?' }];
for (let turn = 0; turn < 4; turn++) {
  const res = await fetch(process.env.OPENAI_BASE_URL + (responses ? '/responses' : '/chat/completions'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.OPENAI_API_KEY },
    body: JSON.stringify({ model: 'gpt-4o-mini', temperature: 0, seed: 7, stream, tools,
      ...(responses ? { input: messages } : { messages }) }),
  });
  if (!res.ok) { console.error('model error ' + res.status); process.exit(3); }
  let text = null, calls = [];
  if (stream) {
    for (const line of (await res.text()).split('\\n')) {
      if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
      const e = JSON.parse(line.slice(6));
      if (responses && e.type === 'response.completed') {
        for (const o of e.response.output) {
          if (o.type === 'message') text = o.content[0].text;
          else calls.push({ id: o.call_id, type: 'function', function: { name: o.name, arguments: o.arguments } });
        }
      } else if (!responses) {
        const d = e.choices[0]?.delta ?? {};
        if (d.content) text = (text ?? '') + d.content;
        for (const { index, ...c } of d.tool_calls ?? []) calls.push(c);
      }
    }
  } else {
    const m = (await res.json()).choices[0].message;
    text = m.content; calls = m.tool_calls ?? [];
  }
  if (!calls.length) { console.log(text); break; }
  if (process.env.BREAK_CRASH) throw new Error('parser broke');
  if (process.env.BREAK_STOP) break;
  for (const c of calls) {
    const out = process.env.REPLAYLAB_TOOLS_URL
      ? await (await fetch(process.env.REPLAYLAB_TOOLS_URL + '/' + c.function.name, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: c.function.arguments })).text()
      : '{"status":"damaged"}';
    const result = process.env.BREAK_TOOL ? 'undefined' : out;
    if (responses) messages.push({ type: 'function_call', call_id: c.id, name: c.function.name, arguments: c.function.arguments },
      { type: 'function_call_output', call_id: c.id, output: result });
    else messages.push({ role: 'assistant', content: text, tool_calls: [c] },
      { role: 'tool', tool_call_id: c.id, name: c.function.name, content: result });
  }
}
`;

/** Records the agent once through the real proxy, then saves that run as a test. */
async function recordSpec(dir: string): Promise<{ spec: RegressionTestSpec; command: string }> {
  const file = path.join(dir, 'agent.mjs');
  fs.writeFileSync(file, AGENT);
  const command = `"${process.execPath}" "${file}"`;
  const model = await startFakeModel((_call, i) => ({
    body: i === 0 ? chatReply(null, TOOL_CALLS) : chatReply('{"refund":true}'),
  }));
  const app = await startReplaylab({ upstreamBaseUrl: `${model.url}/v1` });
  try {
    const messages = [
      { role: 'system' as const, content: 'Reply only with JSON.' },
      { role: 'user' as const, content: 'Refund A1?' },
    ];
    const tools = [{ type: 'function', function: { name: 'lookup_order', parameters: {} } }];
    const settings = { model: 'gpt-4o-mini', temperature: 0, seed: 7, tools };
    const url = `${app.url}/v1/chat/completions`;
    await postJson(url, { ...settings, messages });
    const second = [
      ...messages,
      { role: 'assistant' as const, content: null, tool_calls: TOOL_CALLS },
      { role: 'tool' as const, tool_call_id: 'call_1', name: 'lookup_order', content: '{"status":"damaged"}' },
    ];
    await postJson(url, { ...settings, messages: second });

    const run = app.store.listRuns()[0];
    const spec = createTestSpecFromRun(app.store, {
      runId: run.id,
      stepIndex: run.stepCount - 1,
      name: 'Refund agent',
      description: '',
      model: 'gpt-4o-mini',
      messages: second as RegressionTestSpec['requestMessages'],
      assertions: [
        { id: '1', type: 'json_valid' },
        { id: '2', type: 'tool_called', value: 'lookup_order' },
      ],
    });
    return { spec, command };
  } finally {
    await Promise.all([app.close(), model.close()]);
  }
}

test('Agent tests pass for a healthy agent and fail for each kind of broken agent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-agent-'));
  try {
    const { spec, command } = await recordSpec(dir);
    const run = async (env: Record<string, string>, allowPromptChanges = false) => {
      Object.assign(process.env, env);
      try {
        return await runRegressionSpec(spec, {
          mode: 'agent',
          config: testConfig(),
          agent: { command, live: false, allowPromptChanges },
        });
      } finally {
        for (const key of Object.keys(env)) delete process.env[key];
      }
    };

    for (const env of [
      {},
      { AGENT_STREAM: '1' },
      { AGENT_STREAM: '1', AGENT_API: 'responses' },
    ] as Array<Record<string, string>>) {
      const ok = await run(env);
      assert.deepEqual(ok.problems, [], `${JSON.stringify(env)}: ${ok.commandOutput}`);
      assert.equal(ok.passed, true);
    }

    const broken: Array<[string, RegExp]> = [
      ['BREAK_PROMPT', /system message 1 changed from "Reply only with JSON." to "Reply with a poem."/],
      ['BREAK_CRASH', /exit code 1/],
      ['BREAK_STOP', /1 of 2 recorded model calls/],
      ['BREAK_TOOL', /tool message 4 changed/],
    ];
    for (const [flag, expected] of broken) {
      const result = await run({ [flag]: '1' });
      assert.equal(result.passed, false, flag);
      assert.match(result.problems.join('\n'), expected);
    }
    assert.equal((await run({ BREAK_PROMPT: '1' }, true)).passed, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Live tests keep temperature, seed, and tools, and run the real agent with --agent', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-agent-live-'));
  let answer = '{"refund":true}';
  const model = await startFakeModel(({ body }) => ({
    body: (body.messages as unknown[]).length > 2 ? chatReply(answer) : chatReply(null, TOOL_CALLS),
  }));
  try {
    const { spec, command } = await recordSpec(dir);
    exportTestSpecToDisk(dir, spec);
    const upstream = ['--dir', dir, '--upstream', `${model.url}/v1`];

    assert.equal((await runCli(['test', '--live', ...upstream])).exitCode, 0);
    assert.equal(model.calls[0].body.seed, 7);
    assert.equal(model.calls[0].body.temperature, 0);
    assert.ok(Array.isArray(model.calls[0].body.tools));

    const agentArgs = ['test', '--agent', command, '--live', ...upstream];
    assert.equal((await runCli(agentArgs)).exitCode, 0);
    answer = 'Sorry, here is a poem';
    assert.equal((await runCli(agentArgs)).exitCode, 1);
  } finally {
    await model.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('The test command fails on typos, broken files, and missing tests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replaylab-cli-'));
  try {
    assert.equal((await runCli(['test', '--dir', dir])).exitCode, 1);
    assert.equal((await runCli(['test', '--dir', dir, '--pass-with-no-tests'])).exitCode, 0);
    assert.equal((await runCli(['test', '--agnet', 'x'])).exitCode, 1);
    fs.writeFileSync(path.join(dir, 'bad.replaylab-test.json'), '{ not json');
    assert.equal(
      (await runCli(['test', '--dir', dir, '--pass-with-no-tests'])).exitCode,
      1,
      'a broken test file must not be skipped silently'
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Replay keeps the original endpoint and drops settings that need streaming', async () => {
  const model = await startFakeModel((call) => ({
    body: call.path.endsWith('/responses')
      ? { output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }] }
      : chatReply('ok'),
  }));
  const app = await startReplaylab({ upstreamBaseUrl: `${model.url}/v1`, upstreamApiKey: 'k' });
  try {
    const record = async (api: string, body: Record<string, unknown>) => {
      await postJson(`${app.url}/v1/${api}`, { model: 'gpt-4o-mini', ...body }, {
        'x-replaylab-run-id': api.replace('/', '_'),
      });
      model.calls.length = 0;
      const res = await postJson(`${app.url}/api/runs/${api.replace('/', '_')}/replay`, {
        fromStepIndex: 0,
        temperature: 0.1,
      });
      const { replayedOutputText } = (await res.json()) as { replayedOutputText: string };
      assert.equal(replayedOutputText, 'ok');
      return model.calls[0];
    };

    const chat = await record('chat/completions', {
      messages: [{ role: 'user', content: 'hi' }],
      stream_options: { include_usage: true },
      seed: 7,
    });
    assert.equal('stream_options' in chat.body, false);
    assert.equal(chat.body.seed, 7);

    const responses = await record('responses', {
      instructions: 'Be brief',
      input: 'hi',
      max_output_tokens: 20,
    });
    assert.equal(responses.path, '/v1/responses');
    assert.equal(responses.body.instructions, 'Be brief');
    assert.equal(responses.body.max_output_tokens, 20);
    assert.equal(responses.body.temperature, 0.1);
    assert.equal('messages' in responses.body, false);
  } finally {
    await Promise.all([app.close(), model.close()]);
  }
});
