export type AppTab = 'runs' | 'tests' | 'overview' | 'privacy' | 'terms';

export interface Route {
  tab: AppTab;
  runId: string | null;
}

const TABS: AppTab[] = ['runs', 'tests', 'overview', 'privacy', 'terms'];

/** Reads `#/tests` or `#/runs/<id>`, so pages can be bookmarked and Back works. */
export function parseRoute(hash: string): Route {
  const [tab, id] = hash.replace(/^#\/?/, '').split('/');
  if (!TABS.includes(tab as AppTab)) return { tab: 'runs', runId: null };
  let runId: string | null = null;
  try {
    runId = tab === 'runs' && id ? decodeURIComponent(id) : null;
  } catch {
    // A damaged link still opens the run list.
  }
  return { tab: tab as AppTab, runId };
}

export function formatRoute({ tab, runId }: Route): string {
  return tab === 'runs' && runId ? `#/runs/${encodeURIComponent(runId)}` : `#/${tab}`;
}
