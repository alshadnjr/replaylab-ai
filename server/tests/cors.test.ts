import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp } from '../src/app.js';
import type { ReplaylabConfig } from '../src/config.js';
import { ReplaylabStore } from '../src/db.js';

function startServer(app: ReturnType<typeof createApp>['app']): Promise<{
  url: string;
  close: () => Promise<void>;
}> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid addr');
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

test('CORS allows configured local origins and omits Access-Control-Allow-Origin for disallowed origins', async () => {
  const store = new ReplaylabStore(':memory:');
  const config: ReplaylabConfig = {
    host: '127.0.0.1',
    port: 0,
    dbPath: ':memory:',
    testsDir: '/tmp/replaylab-cors-tests-unused',
    legacyTestsDir: '/tmp/replaylab-cors-legacy-unused',
    upstreamBaseUrl: 'https://api.openai.com/v1',
    upstreamApiKey: '',
    demoSeed: false,
  };
  const { app } = createApp(config, store);
  const srv = await startServer(app);

  try {
    const allowedGet = await fetch(`${srv.url}/api/health`, {
      headers: { Origin: 'http://127.0.0.1:4101' },
    });
    assert.equal(allowedGet.status, 200);
    assert.equal(allowedGet.headers.get('access-control-allow-origin'), 'http://127.0.0.1:4101');

    const disallowedGet = await fetch(`${srv.url}/api/health`, {
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(disallowedGet.status, 200);
    assert.equal(disallowedGet.headers.has('access-control-allow-origin'), false);
    assert.equal(disallowedGet.headers.get('access-control-allow-origin'), null);

    const disallowedOptions = await fetch(`${srv.url}/api/runs`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://127.0.0.1:9999',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(disallowedOptions.headers.has('access-control-allow-origin'), false);
    assert.equal(disallowedOptions.headers.get('access-control-allow-origin'), null);
  } finally {
    store.close();
    await srv.close();
  }
});
