import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { redactPayload, redactString } from '@replaylab-ai/shared';
import { createApp } from '../src/app.js';
import { assertSafeBinding } from '../src/config.js';
import { chatReply, listen, postJson, startFakeModel, startReplaylab, testConfig } from './helpers.js';

const CHAT = { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] };

function getWithHost(url: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    http
      .get(url, { headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      })
      .on('error', reject);
  });
}

test('The server key is only sent to the configured model server', async () => {
  const model = await startFakeModel(() => ({ body: chatReply('ok') }));
  const other = await startFakeModel(() => ({ body: chatReply('ok') }));
  const app = await startReplaylab({
    upstreamBaseUrl: `${model.url}/v1`,
    upstreamApiKey: 'sk-server-owned-key-123456',
  });
  try {
    const toOther = { 'x-replaylab-upstream-url': `${other.url}/v1` };
    await postJson(`${app.url}/v1/chat/completions`, CHAT);
    await postJson(`${app.url}/v1/chat/completions`, CHAT, toOther);
    const runId = app.store.listRuns()[0].id;
    await postJson(`${app.url}/api/runs/${runId}/replay`, { fromStepIndex: 0 }, toOther);

    assert.equal(model.calls[0].authorization, 'Bearer sk-server-owned-key-123456');
    assert.equal(other.calls.length, 2);
    assert.ok(other.calls.every((c) => c.authorization === undefined));

    await postJson(`${app.url}/v1/chat/completions`, CHAT, {
      ...toOther,
      authorization: 'Bearer callers-own-key',
    });
    assert.equal(other.calls[2].authorization, 'Bearer callers-own-key');
  } finally {
    await Promise.all([app.close(), model.close(), other.close()]);
  }
});

test('Other websites cannot change data or read it through a rebound domain', async () => {
  const app = await startReplaylab({ demoSeed: true, allowedHosts: ['replaylab.internal'] });
  try {
    const clear = (headers: Record<string, string>) =>
      fetch(`${app.url}/api/demo/clear`, { method: 'POST', headers });
    assert.equal((await clear({ origin: 'https://evil.example.com' })).status, 403);
    assert.equal((await clear({ origin: 'null' })).status, 403);
    assert.equal((await clear({ 'sec-fetch-site': 'cross-site' })).status, 403);
    assert.equal(app.store.listRuns().length, 4);
    assert.equal((await clear({ origin: app.url })).status, 200);

    assert.equal(await getWithHost(`${app.url}/api/runs`, 'evil.example.com'), 403);
    assert.equal(await getWithHost(`${app.url}/api/runs`, 'replaylab.internal'), 200);
    assert.equal(await getWithHost(`${app.url}/api/runs`, 'localhost:4100'), 200);

    const res = await fetch(`${app.url}/api/health`);
    assert.match(res.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await app.close();
  }
});

test('An access token protects the API and proxy, and is required on a network address', async () => {
  assert.throws(() => assertSafeBinding(testConfig({ host: '0.0.0.0' })), /ACCESS_TOKEN/);
  assert.doesNotThrow(() =>
    assertSafeBinding(testConfig({ host: '0.0.0.0', accessToken: 'team-token' }))
  );

  const app = await startReplaylab({ accessToken: 'team-token' });
  try {
    assert.equal((await fetch(`${app.url}/api/runs`)).status, 401);
    assert.equal((await postJson(`${app.url}/v1/chat/completions`, CHAT)).status, 401);
    const withHeader = await fetch(`${app.url}/api/runs`, {
      headers: { 'x-replaylab-access-token': 'team-token' },
    });
    assert.equal(withHeader.status, 200);

    assert.equal((await postJson(`${app.url}/api/session`, { token: 'wrong' })).status, 401);
    const login = await postJson(`${app.url}/api/session`, { token: 'team-token' });
    const cookie = login.headers.get('set-cookie') ?? '';
    assert.match(cookie, /HttpOnly/);
    assert.equal(cookie.includes('team-token'), false);
    const withCookie = await fetch(`${app.url}/api/runs`, {
      headers: { cookie: cookie.split(';')[0] },
    });
    assert.equal(withCookie.status, 200);
  } finally {
    await app.close();
  }
});

test('The public demo has no proxy, takes no keys, and keeps visitors apart', async () => {
  const server = await listen(
    createApp(testConfig({ publicDemo: true, upstreamApiKey: 'sk-never-used-here-123' })).app
  );
  const countRuns = async () => {
    const res = await fetch(`${server.url}/api/runs`);
    return ((await res.json()) as { runs: unknown[] }).runs.length;
  };
  try {
    assert.equal((await postJson(`${server.url}/v1/chat/completions`, CHAT)).status, 403);
    assert.equal((await postJson(`${server.url}/api/runs/import`, {})).status, 403);
    assert.equal((await postJson(`${server.url}/api/tests/run`, { mode: 'live' })).status, 403);
    const withKey = await postJson(
      `${server.url}/api/runs/demo_refund_json_fail/replay`,
      { fromStepIndex: 2 },
      { 'x-replaylab-upstream-key': 'sk-visitor-key-123456' }
    );
    assert.equal(withKey.status, 403);

    const cleared = await postJson(`${server.url}/api/demo/clear`, {});
    assert.equal(cleared.status, 200);
    assert.equal(cleared.headers.get('set-cookie'), null);
    assert.equal(await countRuns(), 4, 'one visitor must not change what others see');
  } finally {
    await server.close();
  }
});

test('Demo changes survive when every request reaches a different server copy', async () => {
  const copies = [
    await listen(createApp(testConfig({ publicDemo: true })).app),
    await listen(createApp(testConfig({ publicDemo: true })).app),
  ];
  let state: unknown = null;
  let turn = 0;
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await postJson(`${copies[turn++ % 2].url}/api/demo/call`, { method, path, body, state });
    const answer = (await res.json()) as { demoResult: T; demoState: unknown };
    assert.ok(res.ok, `${method} ${path}: ${JSON.stringify(answer)}`);
    state = answer.demoState ?? state;
    return answer.demoResult;
  };
  const messages = [{ role: 'system', content: 'Reply only with valid JSON' }];
  try {
    const { replayedRun } = await call<{ replayedRun: { id: string } }>(
      'POST',
      '/runs/demo_refund_json_fail/replay',
      { fromStepIndex: 2, editedMessages: messages, simulateDemoFix: true }
    );
    assert.equal((await call<{ runs: unknown[] }>('GET', '/runs')).runs.length, 5);
    await call('POST', '/tests', {
      runId: replayedRun.id,
      stepIndex: 2,
      name: 'Saved in the demo',
      description: '',
      model: 'gpt-4o-mini',
      messages,
      assertions: [{ id: '1', type: 'json_valid' }],
      exportToDisk: false,
    });
    assert.equal((await call<{ tests: unknown[] }>('GET', '/tests')).tests.length, 2);
    const checked = await call<{ passed: number; failed: number }>('POST', '/tests/run', {
      mode: 'offline',
    });
    assert.deepEqual([checked.passed, checked.failed], [2, 0]);
    await call('DELETE', `/runs/${replayedRun.id}`);
    assert.equal((await call<{ runs: unknown[] }>('GET', '/runs')).runs.length, 4);

    const url = `${copies[0].url}/api/demo/call`;
    const damaged = { runs: [{ id: 'x' }], steps: [], regression_tests: [] };
    const bad = await postJson(url, { method: 'GET', path: '/runs', state: damaged });
    assert.equal(bad.status, 400);
    const importing = await postJson(url, { method: 'POST', path: '/runs/import', body: {} });
    assert.equal(importing.status, 403, 'the demo limits also apply to wrapped requests');
  } finally {
    await Promise.all(copies.map((copy) => copy.close()));
  }
});

test('Secrets are masked in text, JSON strings, and objects, but normal text is kept', () => {
  // Joined at runtime so secret scanners do not mistake these fakes for real keys.
  const fake = (...parts: string[]) => parts.join('');
  const secrets = [
    fake('sk_', 'live_', '51HxQ2eZvKYlo2C0aBcDeFgH'),
    fake('xo', 'xb-', '123456789012-abcdefGHIJKL'),
    fake('hf', '_', 'abcdefghijklmnopqrstuvwxyz123456'),
    fake('gs', 'k_', 'abcdefghijklmnopqrstuvwxyz123456'),
    '4242 4242 4242 4242',
  ];
  for (const secret of secrets) {
    assert.equal(redactString(`value ${secret} end`).includes(secret), false, secret);
  }

  const args = JSON.stringify({ user: 'sam', password: 'hunter2hunter2', dbSecret: 'x9x9x9x9' });
  const maskedArgs = redactString(args);
  assert.equal(maskedArgs.includes('hunter2'), false);
  assert.equal(maskedArgs.includes('x9x9x9x9'), false);
  assert.deepEqual(Object.keys(JSON.parse(maskedArgs) as object), ['user', 'password', 'dbSecret']);
  assert.equal(redactString(JSON.stringify({ body: args })).includes('hunter2'), false);
  assert.equal(redactString('AWS_SECRET_ACCESS_KEY=abcd1234efgh').includes('abcd1234'), false);

  const masked = redactPayload({ client_secret: 'shhhh-secret', token: 'abc123abc', max_tokens: 50 });
  assert.equal(JSON.stringify(masked).includes('shhhh'), false);
  assert.equal(JSON.stringify(masked).includes('abc123abc'), false);
  assert.equal(masked.max_tokens, 50);

  const normal = 'Order 1234567890123456 used 4,242 tokens. The password reset page works.';
  assert.equal(redactString(normal), normal);
  assert.deepEqual(redactPayload({ token: 'Hello', logprob: -0.1 }), { token: 'Hello', logprob: -0.1 });
  assert.deepEqual(redactPayload(masked), masked, 'masking twice must not change the result');
});
