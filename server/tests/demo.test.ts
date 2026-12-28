import assert from 'node:assert/strict';
import test from 'node:test';
import { ReplaylabStore } from '../src/db.js';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';

test('Demo mode seeds labelled sample failures, redacts tokens, and supports simulated replay without API key', async () => {
  const store = new ReplaylabStore(':memory:');
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '/tmp/replaylab-demo-tests-unused',
    legacyTestsDir: '/tmp/replaylab-legacy-unused',
    upstreamBaseUrl: 'https://api.openai.com/v1',
    upstreamApiKey: '',
    demoSeed: true,
  };
  const { app } = createApp(config, store);
  const srv = await new Promise<{ url: string; close: () => Promise<void> }>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => {
      const a = s.address();
      if (!a || typeof a === 'string') throw new Error('bad');
      resolve({
        url: `http://127.0.0.1:${a.port}`,
        close: () => new Promise<void>((res) => s.close(() => res())),
      });
    });
  });

  try {
    const listRes = await fetch(`${srv.url}/api/runs`);
    assert.equal(listRes.status, 200);
    const { runs } = (await listRes.json()) as {
      runs: Array<{ id: string; source: string; status: string; name: string }>;
    };
    assert.equal(runs.length, 4);
    assert.ok(runs.every((r) => r.source === 'demo' && r.name.includes('[Sample]')));

    // Check demo authorization header redaction
    const refundDetail = store.getRunDetail('demo_refund_json_fail');
    assert.ok(refundDetail);
    assert.equal(
      JSON.stringify(refundDetail).includes('sk-demo-sample-placeholder-0001'),
      false
    );

    // The offline sample only shows a fix for the edit it was written for
    const refundMessages = refundDetail.steps[2].requestBody.messages;
    const simulate = async (systemPrompt?: string) => {
      const res = await fetch(`${srv.url}/api/runs/demo_refund_json_fail/replay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromStepIndex: 2,
          simulateDemoFix: true,
          ...(systemPrompt
            ? {
                editedMessages: [
                  { role: 'system', content: systemPrompt },
                  ...refundMessages.slice(1),
                ],
              }
            : {}),
        }),
      });
      assert.equal(res.status, 200);
      return (await res.json()) as {
        replayedRun: { status: string };
        replayedOutputText: string;
        simulation: { fixApplied: boolean; note: string };
      };
    };

    const fixed = await simulate('You are a refund agent. Reply only with valid JSON.');
    assert.equal(fixed.replayedRun.status, 'completed');
    assert.equal(fixed.simulation.fixApplied, true);
    assert.doesNotThrow(() => JSON.parse(fixed.replayedOutputText));

    for (const prompt of [undefined, 'Reply only with the word banana.']) {
      const same = await simulate(prompt);
      assert.equal(same.replayedRun.status, 'failed');
      assert.equal(same.simulation.fixApplied, false);
      assert.match(same.simulation.note, /valid JSON/);
    }

    // Clear demo endpoint removes demo runs cleanly
    const clearRes = await fetch(`${srv.url}/api/demo/clear`, { method: 'POST' });
    assert.equal(clearRes.status, 200);
    assert.equal(store.listRuns({ source: 'demo' }).length, 0);
  } finally {
    store.close();
    await srv.close();
  }
});
