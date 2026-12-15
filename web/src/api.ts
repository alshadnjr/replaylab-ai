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
  serverless?: boolean;
}

export interface RegressionTestListItem {
  spec: RegressionTestSpec;
  lastResults: AssertionResult[] | null;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string | { message?: string } } | null;
    const msg =
      typeof errObj?.error === 'string'
        ? errObj.error
        : errObj?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return parsed as T;
}

export const replaylabApi = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),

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
