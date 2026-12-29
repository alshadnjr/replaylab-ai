import { startDemoServer } from './demo-server';
import type {
  AgentRun,
  AssertionResult,
  AssertionRule,
  ChatMessage,
  RegressionTestSpec,
  ReplayComparison,
  ReplaylabBundle,
  ReplayPayload,
  RunDetail,
} from '@replaylab-ai/shared';

export interface HealthResponse {
  status: string;
  host: string;
  port: number;
  upstreamConfigured: boolean;
  upstreamBaseUrl: string;
  publicDemo?: boolean;
}

export interface RegressionTestListItem {
  spec: RegressionTestSpec;
  lastResults: AssertionResult[] | null;
}

/** The server wants a login before it shows any data. */
export class LoginRequiredError extends Error {}

const DEMO_STATE_KEY = 'replaylab-demo-state';

function readDemoState(): string | null {
  try {
    return sessionStorage.getItem(DEMO_STATE_KEY);
  } catch {
    return null;
  }
}

/**
 * The visitor's own changes on the public demo, as JSON. They stay in this browser tab,
 * because the demo server remembers nothing between requests.
 */
let demoState = readDemoState();
let isPublicDemo = demoState !== null;

function saveDemoState(state: string | null): void {
  demoState = state;
  try {
    if (state === null) sessionStorage.removeItem(DEMO_STATE_KEY);
    else sessionStorage.setItem(DEMO_STATE_KEY, state);
  } catch {
    // Storage is blocked or full: the changes last until the page is reloaded.
  }
}

function fetchFromDemo(url: string, init?: RequestInit): Promise<Response> {
  const method = init?.method ?? 'GET';
  if (method === 'GET' && demoState === null) return fetch(url, init);
  const body = typeof init?.body === 'string' ? init.body : 'null';
  const path = JSON.stringify(url.replace(/^\/api/, ''));
  return fetch('/api/demo/call', {
    method: 'POST',
    headers: { ...(init?.headers as Record<string, string>), 'Content-Type': 'application/json' },
    body: `{"method":"${method}","path":${path},"body":${body},"state":${demoState ?? 'null'}}`,
  });
}

/** True on GitHub Pages, where the demo answers its own requests inside the page. */
export const IS_BROWSER_DEMO = import.meta.env.MODE === 'demo';
const inPageServer = startDemoServer?.();

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = inPageServer
    ? await (await inPageServer)(url, init)
    : await (isPublicDemo ? fetchFromDemo(url, init) : fetch(url, init));
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (parsed && typeof parsed === 'object' && 'demoResult' in parsed) {
    const answer = parsed as { demoResult: unknown; demoState?: unknown };
    if (answer.demoState) saveDemoState(JSON.stringify(answer.demoState));
    parsed = answer.demoResult;
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string | { message?: string }; code?: string } | null;
    const msg =
      typeof errObj?.error === 'string'
        ? errObj.error
        : errObj?.error?.message || `Request failed (${res.status})`;
    if (errObj?.code === 'access_token_required') throw new LoginRequiredError(msg);
    throw new Error(msg);
  }
  return parsed as T;
}

export const replaylabApi = {
  login: (token: string) =>
    requestJson<{ ok: boolean }>('/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }),

  getHealth: async () => {
    const health = await requestJson<HealthResponse>('/api/health');
    if (inPageServer) return health;
    isPublicDemo = Boolean(health.publicDemo);
    if (!isPublicDemo) saveDemoState(null);
    return health;
  },

  listRuns: (params?: { status?: string; source?: string; q?: string }) => {
    const search = new URLSearchParams();
    if (params?.status && params.status !== 'all') search.set('status', params.status);
    if (params?.source && params.source !== 'all') search.set('source', params.source);
    if (params?.q) search.set('q', params.q);
    const qs = search.toString();
    return requestJson<{ runs: AgentRun[] }>(`/api/runs${qs ? `?${qs}` : ''}`);
  },

  getRun: (id: string) => requestJson<RunDetail>(`/api/runs/${encodeURIComponent(id)}`),

  deleteRun: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/runs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  replayRun: (
    id: string,
    payload: ReplayPayload,
    optionalUpstreamKey?: string
  ) =>
    requestJson<ReplayComparison>(`/api/runs/${encodeURIComponent(id)}/replay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(optionalUpstreamKey?.trim()
          ? { 'x-replaylab-upstream-key': optionalUpstreamKey.trim() }
          : {}),
      },
      body: JSON.stringify(payload),
    }),

  listTests: () => requestJson<{ tests: RegressionTestListItem[] }>('/api/tests'),

  saveAsTest: (body: {
    runId: string;
    stepIndex: number;
    name: string;
    description: string;
    model: string;
    messages: ChatMessage[];
    assertions: AssertionRule[];
    exportToDisk: boolean;
  }) =>
    requestJson<{ spec: RegressionTestSpec; exportedPath: string | null }>('/api/tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),

  runTests: (mode: 'offline' | 'live', optionalUpstreamKey?: string) =>
    requestJson<{
      passed: number;
      failed: number;
      results: Array<{
        slug: string;
        name: string;
        passed: boolean;
        assertions: AssertionResult[];
        problems: string[];
      }>;
    }>('/api/tests/run', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(optionalUpstreamKey?.trim()
          ? { 'x-replaylab-upstream-key': optionalUpstreamKey.trim() }
          : {}),
      },
      body: JSON.stringify({ mode }),
    }),

  deleteTest: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/tests/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  seedDemo: () =>
    requestJson<{ seededRuns: number; seededTests: number }>('/api/demo/seed', {
      method: 'POST',
    }),

  clearDemo: () =>
    requestJson<{ cleared: boolean }>('/api/demo/clear', { method: 'POST' }),

  exportRun: (id: string) =>
    requestJson<ReplaylabBundle>(`/api/runs/${encodeURIComponent(id)}/export`),

  importRun: (bundle: unknown) =>
    requestJson<RunDetail>('/api/runs/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    }),
};
