import { createApiRouter } from '../../../server/src/api';
import type { ReplaylabConfig } from '../../../server/src/config';
import { ReplaylabStore, type StoreSnapshot } from '../../../server/src/db';
import { seedDemoData } from '../../../server/src/demo';

const STATE_KEY = 'replaylab-demo-state';

const CONFIG: ReplaylabConfig = {
  host: '127.0.0.1',
  port: 4100,
  dbPath: ':memory:',
  testsDir: '',
  legacyTestsDir: '',
  upstreamBaseUrl: 'https://api.openai.com/v1',
  upstreamApiKey: '',
  demoSeed: true,
  publicDemo: true,
};

/** The visitor's own copy from this browser tab, or fresh sample data. */
function openStore(): ReplaylabStore {
  try {
    const saved = sessionStorage.getItem(STATE_KEY);
    if (saved) {
      const store = new ReplaylabStore(':memory:');
      store.restore(JSON.parse(saved) as StoreSnapshot);
      return store;
    }
  } catch {
    // Storage is blocked or the copy is damaged: start again with the samples.
  }
  const store = new ReplaylabStore(':memory:');
  seedDemoData(store);
  return store;
}

/** Runs the real API inside the page. Nothing is sent anywhere. */
export async function startDemoServer() {
  const store = openStore();
  const router = createApiRouter(store, CONFIG) as unknown as {
    handle: (url: string, init?: RequestInit) => Promise<Response>;
  };
  return async (url: string, init?: RequestInit): Promise<Response> => {
    const response = await router.handle(url.replace(/^\/api/, ''), init);
    if (response.ok && init?.method && init.method !== 'GET') {
      try {
        sessionStorage.setItem(STATE_KEY, JSON.stringify(store.snapshot()));
      } catch {
        // Storage is blocked or full: the changes last until the page is reloaded.
      }
    }
    return response;
  };
}
