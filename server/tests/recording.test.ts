import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatMessage } from '@replaylab-ai/shared';
import { buildExportBundle, importUntrustedBundle } from '../src/bundle.js';
import { ReplaylabStore } from '../src/db.js';
import { lookupCostUsd } from '../src/pricing.js';
import { chatReply, llmStep, postJson, startFakeModel, startReplaylab } from './helpers.js';

const toolCall = (id: string) => ({
  id,
  type: 'function' as const,
  function: { name: 'lookup', arguments: '{}' },
});

test('Parallel calls in one run each get their own step number', async () => {
  const model = await startFakeModel(() => ({ body: chatReply('ok') }));
  const app = await startReplaylab({ upstreamBaseUrl: `${model.url}/v1` });
  try {
    await Promise.all(
      [1, 2, 3, 4].map((n) =>
        postJson(
          `${app.url}/v1/chat/completions`,
          { model: 'gpt-4o-mini', messages: [{ role: 'user', content: `part ${n}` }] },
          { 'x-replaylab-run-id': 'run_parallel' }
        )
      )
    );
    const indexes = app.store.getStepsForRun('run_parallel').map((s) => s.stepIndex);
    assert.deepEqual(indexes, [0, 1, 2, 3]);
  } finally {
    await Promise.all([app.close(), model.close()]);
  }
});

test('Agents with the same first prompt are kept in separate runs', () => {
  const store = new ReplaylabStore(':memory:');
  const prompt: ChatMessage[] = [{ role: 'user', content: 'Do the daily check' }];
  for (const id of ['a', 'b']) {
    store.createRun({ id: `run_${id}`, name: id, source: 'proxy', model: 'gpt-4o-mini' });
    store.appendStep(llmStep(`run_${id}`, prompt, { toolCalls: [toolCall(`call_${id}`)] }));
  }
  const nextTurn = (callId: string): ChatMessage[] => [
    ...prompt,
    { role: 'assistant', content: null, tool_calls: [toolCall(callId)] },
    { role: 'tool', tool_call_id: callId, content: 'done' },
  ];
  assert.equal(store.findContinuationRun(nextTurn('call_a'))?.run.id, 'run_a');
  assert.equal(store.findContinuationRun(nextTurn('call_b'))?.run.id, 'run_b');
  assert.equal(store.findContinuationRun(nextTurn('call_unknown')), null);
  store.close();
});

test('A run that recovers after a retry is completed, and a real failure stays failed', () => {
  const store = new ReplaylabStore(':memory:');
  const prompt: ChatMessage[] = [{ role: 'user', content: 'hello' }];
  store.createRun({ id: 'r', name: 'r', source: 'proxy', model: 'gpt-4o-mini' });
  store.appendStep(
    llmStep('r', prompt, { kind: 'error', statusCode: 429, errorMessage: 'Rate limited' })
  );
  assert.equal(store.getRunById('r')?.status, 'failed');
  store.appendStep(llmStep('r', [{ role: 'user', content: 'another task' }]));
  assert.equal(store.getRunById('r')?.status, 'failed', 'a different request is not a retry');
  store.appendStep(llmStep('r', prompt, { assistantText: 'hi' }));
  assert.equal(store.getRunById('r')?.status, 'completed');
  assert.equal(store.getRunById('r')?.errorSummary, null);
  store.close();
});

test('Search covers runs older than the newest 200 and treats % as plain text', () => {
  const store = new ReplaylabStore(':memory:');
  store.createRun({ id: 'old', name: 'Needle 100% done', source: 'proxy', model: 'm' });
  for (let i = 0; i < 205; i += 1) {
    store.createRun({ id: `new_${i}`, name: `Run ${i}`, source: 'proxy', model: 'm' });
  }
  assert.equal(store.listRuns().length, 200);
  assert.deepEqual(store.listRuns({ q: 'needle' }).map((r) => r.id), ['old']);
  assert.deepEqual(store.listRuns({ q: '100%' }).map((r) => r.id), ['old']);
  store.close();
});

test('Costs use the exact model price, and unknown models have no price', () => {
  const M = 1_000_000;
  assert.equal(lookupCostUsd('gpt-4.1-nano', M, M), 0.5);
  assert.equal(lookupCostUsd('gpt-4.1-2025-04-14', M, M), 10);
  assert.equal(lookupCostUsd('claude-opus-5-6', M, M), 24);
  assert.equal(lookupCostUsd('anthropic/claude-sonnet-5-6', M, M), 12);
  assert.equal(lookupCostUsd('claude-haiku-5-5', 100_000, 0), 0.01);
  assert.equal(lookupCostUsd('claude-haiku-5-5', 200_000, 0), 0.1);
  assert.equal(lookupCostUsd('my-local-model', M, M), null);
});

test('A run with extra request settings survives export and import', () => {
  const store = new ReplaylabStore(':memory:');
  store.createRun({ id: 'r', name: 'r', source: 'proxy', model: 'gpt-4o-mini' });
  const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }];
  store.appendStep(
    llmStep('r', messages, {
      requestBody: {
        model: 'gpt-4o-mini',
        messages,
        seed: 7,
        stream: true,
        stream_options: { include_usage: true },
      },
    })
  );
  const text = JSON.stringify(buildExportBundle(store.getRunDetail('r')!));
  const imported = importUntrustedBundle(store, text, text.length);
  assert.equal(imported.steps[0].requestBody.seed, 7);
  store.close();
});
