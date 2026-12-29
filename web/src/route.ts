export type AppTab = 'runs' | 'tests' | 'overview' | 'privacy' | 'terms';

export interface Route {
  tab: AppTab;
  runId: string | null;
}

const TABS: AppTab[] = ['runs', 'tests', 'overview', 'privacy', 'terms'];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Reads `#/tests` or `#/runs/<id>`, so pages can be bookmarked and Back works. */
export function parseRoute(hash: string): Route {
  // Visitors of a hosted copy start at the overview; on your own computer the runs come first.
  if (!hash.replace(/^#\/?/, '') && !LOCAL_HOSTS.includes(location.hostname)) {
    return { tab: 'overview', runId: null };
  }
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
