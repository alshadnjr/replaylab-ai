import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRun, ChatMessage, ReplayComparison, RunDetail } from '@replaylab-ai/shared';
import { normalizeSearchQuery } from '@replaylab-ai/shared';
import { IS_BROWSER_DEMO, LoginRequiredError, replaylabApi, type RegressionTestListItem } from './api';
import { CommandPalette, type Command } from './components/CommandPalette';
import { ConfirmModal } from './components/ConfirmModal';
import { HeaderBar } from './components/HeaderBar';
import { LegalView } from './components/LegalView';
import { LoginView } from './components/LoginView';
import { OverviewView } from './components/OverviewView';
import { ReplayModal } from './components/ReplayModal';
import { matchesFilter, NO_FILTER, RunFilters, type RunFilter } from './components/RunFilters';
import { displayName, RunList, RunsPlaceholder } from './components/RunList';
import { RunsOverview } from './components/RunsOverview';
import { RunTimeline } from './components/RunTimeline';
import { RunToolbar, type RunsView } from './components/RunToolbar';
import { SaveTestModal } from './components/SaveTestModal';
import { SetupGuide } from './components/SetupGuide';
import { StepInspector } from './components/StepInspector';
import { TestsView } from './components/TestsView';
import { formatRoute, parseRoute, type AppTab } from './route';

const REFRESH_MS = 3000;
/** The server returns at most this many runs, so beyond it the server must do the filtering. */
const SERVER_RUN_LIMIT = 200;

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved =
      localStorage.getItem('replaylab-theme') || localStorage.getItem('rewind-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() => parseRoute(location.hash).tab);
  const [allRuns, setAllRuns] = useState<AgentRun[]>([]);
  const [serverFilteredRuns, setServerFilteredRuns] = useState<AgentRun[] | null>(null);
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [runsView, setRunsView] = useState<RunsView>(() => {
    const saved = localStorage.getItem('replaylab-runs-view');
    return saved === 'table' || saved === 'board' ? saved : 'list';
  });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    () => parseRoute(location.hash).runId
  );
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RunFilter>(NO_FILTER);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [tests, setTests] = useState<RegressionTestListItem[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);
  const [publicDemo, setPublicDemo] = useState(IS_BROWSER_DEMO);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [replayStepIndex, setReplayStepIndex] = useState<number | null>(null);
  const [saveTestTarget, setSaveTestTarget] = useState<{
    stepIndex: number;
    overrideRunId?: string;
    overrideRunName?: string;
    overrideMessages?: ChatMessage[];
    overrideModel?: string;
    overrideOutput?: string;
  } | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'delete-run'; runId: string; label: string }
    | { kind: 'delete-test'; testSlug: string; label: string }
    | { kind: 'clear-demo' }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('replaylab-theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('replaylab-runs-view', runsView);
  }, [runsView]);

  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    // An older message's timer must not hide this one.
    clearTimeout(toastTimer.current);
    setToast({ kind, text });
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const latestRunsRequest = useRef(0);
  const fetchRuns = useCallback(async (options: { quiet?: boolean } = {}) => {
    const request = ++latestRunsRequest.current;
    if (!options.quiet) {
      setLoadingRuns(true);
      setRunsError(null);
    }
    try {
      const q = normalizeSearchQuery(searchQuery);
      const res = await replaylabApi.listRuns({ q });
      const isCut = 
        res.runs.length >= SERVER_RUN_LIMIT && (filter.status !== 'all' || filter.source !== 'all');
      const filtered = isCut ? await replaylabApi.listRuns({ ...filter, q }) : null;
      // A slow answer to an older search must not replace newer results.
      if (request !== latestRunsRequest.current) return;
      setRunsError(null);
      setAllRuns(res.runs);
      setServerFilteredRuns(filtered?.runs ?? null);
      setRunsLoaded(true);
    } catch (err) {
      if (request !== latestRunsRequest.current) return;
      if (err instanceof LoginRequiredError) setNeedsLogin(true);
      setRunsError(err instanceof Error ? err.message : 'Unable to reach Replaylab server');
    } finally {
      if (request === latestRunsRequest.current) setLoadingRuns(false);
    }
  }, [filter, searchQuery]);

  const runs = useMemo(
    () => (serverFilteredRuns ?? allRuns).filter((run) => matchesFilter(run, filter)),
    [serverFilteredRuns, allRuns, filter]
  );

  useEffect(() => {
    if (!runsLoaded) return;
    setSelectedRunId((prev) => {
      if (prev && runs.some((r) => r.id === prev)) return prev;
      // Failures are what people come here for, so open one first.
      return (runs.find((r) => r.status === 'failed') ?? runs[0])?.id ?? null;
    });
  }, [runs, runsLoaded]);

  const fetchTests = useCallback(async () => {
    setLoadingTests(true);
    try {
      const res = await replaylabApi.listTests();
      setTests(res.tests);
    } catch {
      // Non-fatal on initial load
    } finally {
      setLoadingTests(false);
    }
  }, []);

  useEffect(() => {
    void fetchRuns();
  }, [fetchRuns]);

  useEffect(() => {
    void fetchTests();
    replaylabApi
      .getHealth()
      .then((h) => setPublicDemo(Boolean(h.publicDemo)))
      .catch(() => {});
  }, [fetchTests]);

  // New agent runs appear by themselves. The public demo records nothing, so it stays still.
  useEffect(() => {
    if (publicDemo || needsLogin || (activeTab !== 'runs' && !setupOpen)) return;
    const timer = setInterval(() => {
      if (!document.hidden) void fetchRuns({ quiet: true });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [publicDemo, needsLogin, activeTab, setupOpen, fetchRuns]);

  // Keep the address in step with the page. Only a tab change adds a Back entry.
  useEffect(() => {
    const next = formatRoute({ tab: activeTab, runId: selectedRunId });
    if (next === location.hash) return;
    if (location.hash && parseRoute(location.hash).tab !== activeTab) {
      history.pushState(null, '', next);
    } else {
      history.replaceState(null, '', next);
    }
  }, [activeTab, selectedRunId]);

  useEffect(() => {
    const onNavigate = () => {
      const route = parseRoute(location.hash);
      setActiveTab(route.tab);
      if (route.runId) setSelectedRunId(route.runId);
    };
    window.addEventListener('popstate', onNavigate);
    return () => window.removeEventListener('popstate', onNavigate);
  }, []);

  const selectedUpdatedAt = runs.find((r) => r.id === selectedRunId)?.updatedAt;
  // A deleted run stays selected for a moment, until the next one is chosen.
  const isSelectedGone = runsLoaded && !runs.some((r) => r.id === selectedRunId);
  const shownRunId = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
    if (isSelectedGone) return;
    let active = true;
    const isUpdate = shownRunId.current === selectedRunId;
    if (!isUpdate) setLoadingDetail(true);
    replaylabApi
      .getRun(selectedRunId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        shownRunId.current = selectedRunId;
        // Do not move someone who is reading an earlier step when a new step arrives.
        if (!isUpdate) setSelectedStepIndex(Math.max(0, res.steps.length - 1));
      })
      .catch((err) => {
        if (!active) return;
        showToast('err', err instanceof Error ? err.message : 'Failed to load run timeline');
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedRunId, selectedUpdatedAt, isSelectedGone, showToast]);

  const stepsCount = detail?.steps.length ?? 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (document.querySelector('dialog[open]')) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }
      // Leave browser shortcuts such as Ctrl+R alone.
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        setActiveTab('runs');
        setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }
      if (inInput) return;

      if (e.key === 't') {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if (activeTab !== 'runs') {
        return;
      } else if (e.key === 'J' || e.key === 'K' || (runsView !== 'list' && /^[jk]$/.test(e.key))) {
        e.preventDefault();
        const move = e.key.toLowerCase() === 'j' ? 1 : -1;
        const index = runs.findIndex((r) => r.id === selectedRunId) + move;
        setSelectedRunId(runs[Math.max(0, Math.min(runs.length - 1, index))]?.id ?? null);
      } else if (runsView !== 'list') {
        if (e.key === 'Enter' && target === document.body && selectedRunId) setRunsView('list');
      } else if ((e.key === 'j' || e.key === 'ArrowDown') && stepsCount > 0) {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.min(stepsCount - 1, i + 1));
      } else if ((e.key === 'k' || e.key === 'ArrowUp') && stepsCount > 0) {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'r' && detail) {
        e.preventDefault();
        setReplayStepIndex(selectedStepIndex);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepsCount, detail, selectedStepIndex, activeTab, runs, runsView, selectedRunId]);

  const hasDemoRuns = useMemo(() => allRuns.some((r) => r.source === 'demo'), [allRuns]);
  const selectedStep = detail?.steps.find((s) => s.stepIndex === selectedStepIndex) ?? detail?.steps[0];
  const proxyBaseUrl =
    publicDemo
      ? 'http://127.0.0.1:4100/v1'
      : window.location.port === '4101'
      ? `${window.location.protocol}//${window.location.hostname}:4100/v1`
      : `${window.location.origin}/v1`;

  const requestDeleteRun = useCallback(
    (id: string) => {
      const target = runs.find((r) => r.id === id);
      setConfirmAction({ kind: 'delete-run', runId: id, label: target?.name || id });
    },
    [runs]
  );

  const requestDeleteTest = useCallback(
    (slug: string) => {
      const target = tests.find((t) => t.spec.slug === slug);
      setConfirmAction({
        kind: 'delete-test',
        testSlug: slug,
        label: target?.spec.name || slug,
      });
    },
    [tests]
  );

  const handleConfirmAction = useCallback(async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.kind === 'delete-run') {
        await replaylabApi.deleteRun(confirmAction.runId);
        showToast('ok', `Deleted run ${confirmAction.runId}`);
        await fetchRuns();
      } else if (confirmAction.kind === 'delete-test') {
        await replaylabApi.deleteTest(confirmAction.testSlug);
        showToast('ok', `Removed test ${confirmAction.testSlug}`);
        await fetchTests();
      } else if (confirmAction.kind === 'clear-demo') {
        setDemoLoading(true);
        try {
          await replaylabApi.clearDemo();
          showToast('ok', 'Cleared the sample runs');
          await fetchRuns();
        } finally {
          setDemoLoading(false);
        }
      }
      setConfirmAction(null);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Action failed');
    } finally {
      setConfirmBusy(false);
    }
  }, [confirmAction, fetchRuns, fetchTests, showToast]);

  const handleReplayComplete = useCallback(
    async (_comparison: ReplayComparison) => {
      showToast('ok', 'Replay saved as a new run');
      await fetchRuns();
    },
    [fetchRuns, showToast]
  );

  const handleLoadDemo = useCallback(async () => {
    setDemoLoading(true);
    try {
      const res = await replaylabApi.seedDemo();
      await Promise.all([fetchRuns(), fetchTests()]);
      showToast('ok', `Loaded ${res.seededRuns} sample runs`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to load sample failures');
    } finally {
      setDemoLoading(false);
    }
  }, [fetchRuns, fetchTests, showToast]);

  const handleExportRun = useCallback(
    async (id: string) => {
      try {
        const bundle = await replaylabApi.exportRun(id);
        const blob = new Blob([JSON.stringify(bundle, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${id}.replaylab-bundle.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showToast('ok', `Exported ${id}.replaylab-bundle.json`);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Export failed');
      }
    },
    [showToast]
  );

  const handleImportBundle = useCallback(
    async (payload: unknown) => {
      try {
        const imported = await replaylabApi.importRun(payload);
        await fetchRuns();
        setSelectedRunId(imported.run.id);
        showToast('ok', `Imported run ${imported.run.id} (${imported.steps.length} steps)`);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Import failed');
      }
    },
    [fetchRuns, showToast]
  );

  const detailRef = useRef<HTMLDivElement | null>(null);
  /** On a phone the details start below the list, so a tap must bring them into view. */
  const revealDetail = useCallback(() => {
    if (window.innerWidth >= 1024) return;
    setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }, []);

  const openRun = useCallback((id: string) => {
    setSelectedRunId(id);
    setRunsView('list');
    setActiveTab('runs');
    revealDetail();
  }, [revealDetail]);

  const openFailedSample = async () => {
    if (!allRuns.some((r) => r.status === 'failed')) await handleLoadDemo();
    setFilter(NO_FILTER);
    setSearchQuery('');
    setRunsView('list');
    setActiveTab('runs');
    revealDetail();
  };

  const showRuns = (view: RunsView, status = 'all') => {
    setFilter({ ...NO_FILTER, status });
    setRunsView(view);
    setActiveTab('runs');
  };

  const buildCommands = (): Command[] => [
    { id: 'overview', group: 'Go to', label: 'Overview', run: () => setActiveTab('overview') },
    { id: 'list', group: 'Go to', label: 'Runs as a list', run: () => showRuns('list') },
    { id: 'table', group: 'Go to', label: 'Runs as a table', run: () => showRuns('table') },
    { id: 'board', group: 'Go to', label: 'Runs as a board', run: () => showRuns('board') },
    { id: 'failed', group: 'Go to', label: 'Failed runs only', run: () => showRuns(runsView, 'failed') },
    { id: 'tests', group: 'Go to', label: 'CI tests', run: () => setActiveTab('tests') },
    ...(detail
      ? [
          {
            id: 'replay',
            group: 'Do' as const,
            label: `Replay from step ${selectedStepIndex + 1}`,
            hint: 'r',
            run: () => setReplayStepIndex(selectedStepIndex),
          },
          {
            id: 'save-test',
            group: 'Do' as const,
            label: 'Turn this run into a CI test',
            run: () => setSaveTestTarget({ stepIndex: selectedStepIndex }),
          },
          {
            id: 'export',
            group: 'Do' as const,
            label: 'Export this run',
            run: () => void handleExportRun(detail.run.id),
          },
        ]
      : []),
    { id: 'setup', group: 'Do', label: 'Set up with my agent', run: () => setSetupOpen(true) },
    hasDemoRuns
      ? {
          id: 'clear-samples',
          group: 'Do',
          label: 'Clear sample runs',
          run: () => setConfirmAction({ kind: 'clear-demo' }),
        }
      : { id: 'load-samples', group: 'Do', label: 'Load sample runs', run: () => void handleLoadDemo() },
    {
      id: 'theme',
      group: 'Do',
      label: `Use the ${theme === 'dark' ? 'light' : 'dark'} theme`,
      hint: 't',
      run: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    },
    ...allRuns.map((run) => ({
      id: `run-${run.id}`,
      group: 'Runs' as const,
      label: displayName(run),
      hint: run.status,
      run: () => {
        setFilter(NO_FILTER);
        openRun(run.id);
      },
    })),
  ];

  if (needsLogin) {
    return (
      <LoginView
        onLoggedIn={() => {
          setNeedsLogin(false);
          void fetchRuns();
          void fetchTests();
        }}
      />
    );
  }

  const toolbar = (
    <RunToolbar
      view={runsView}
      onViewChange={setRunsView}
      publicDemo={publicDemo}
      onRefresh={() => void fetchRuns()}
      onImportBundle={handleImportBundle}
      onImportError={(msg) => showToast('err', msg)}
    />
  );
  const runFilters = (wide: boolean) => (
    <RunFilters
      allRuns={allRuns}
      shownCount={runs.length}
      filter={filter}
      onFilterChange={setFilter}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchInputRef={searchInputRef}
      wide={wide}
    />
  );
  const placeholderProps = {
    hasAnyRuns: allRuns.length > 0 || searchQuery !== '',
    loading: loadingRuns,
    error: runsError,
    onRetry: () => void fetchRuns(),
    onOpenSetup: () => setSetupOpen(true),
    onLoadDemo: () => void handleLoadDemo(),
    demoLoading,
  };

  return (
    <div className="rl-desk flex min-h-screen flex-col text-[var(--rl-ink)] lg:h-screen lg:overflow-hidden">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        testCount={tests.length}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onOpenPalette={() => setPaletteOpen(true)}
        onOpenSetup={() => setSetupOpen(true)}
        proxyBaseUrl={proxyBaseUrl}
        publicDemo={publicDemo}
      />

      {publicDemo && (
        <p className="border-b border-[var(--rl-border)] bg-[var(--rl-accent-soft)] px-4 py-2 text-xs sm:px-5">
          <strong className="font-semibold">This is a demo with sample data.</strong> It calls no
          model and takes no API keys. Your changes stay in this browser tab.
        </p>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={
            toast.kind === 'ok'
              ? {
                  borderColor: 'var(--rl-ok)',
                  backgroundColor: 'var(--rl-ok-soft)',
                  color: 'var(--rl-ok)',
                }
              : {
                  borderColor: 'var(--rl-err)',
                  backgroundColor: 'var(--rl-err-soft)',
                  color: 'var(--rl-err)',
                }
          }
          className="rl-toast-enter fixed bottom-4 left-4 right-4 z-50 rounded-ctl border px-4 py-3 text-sm font-medium sm:left-auto sm:max-w-md"
        >
          {toast.text}
        </div>
      )}

      {activeTab === 'runs' && runsView === 'list' && (
        <main className="flex min-h-0 flex-1 flex-col gap-3 p-3 lg:flex-row">
          <aside
            aria-label="Recorded agent runs"
            className="panel flex max-h-[70vh] w-full flex-col overflow-hidden lg:h-full lg:max-h-none lg:w-[372px] lg:shrink-0"
          >
            <div className="space-y-3 border-b border-[var(--rl-border)] p-3">
              {toolbar}
              {runFilters(false)}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <RunList
                runs={runs}
                selectedRunId={selectedRunId}
                onSelectRun={(id) => {
                  setSelectedRunId(id);
                  revealDetail();
                }}
                {...placeholderProps}
              />
            </div>
          </aside>
          <div
            ref={detailRef}
            className="flex min-w-0 flex-1 scroll-mt-3 flex-col gap-3 overflow-y-auto rounded-panel"
          >
            <RunTimeline
              detail={detail}
              loading={loadingDetail}
              selectedStepIndex={selectedStepIndex}
              onSelectStep={setSelectedStepIndex}
              onSelectParentRun={setSelectedRunId}
              onExportRun={(id) => void handleExportRun(id)}
              onDeleteRun={requestDeleteRun}
              onOpenReplay={(idx) => setReplayStepIndex(idx)}
              onOpenSaveTest={(idx) => setSaveTestTarget({ stepIndex: idx })}
            />
            {(detail || loadingDetail) && (
              <StepInspector step={selectedStep} loading={loadingDetail} />
            )}
          </div>
        </main>
      )}

      {activeTab === 'runs' && runsView !== 'list' && (
        <main className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mx-auto max-w-[1400px] space-y-3">
            <h1 className="sr-only">Runs</h1>
            <div className="panel space-y-3 p-3">
              {toolbar}
              {runFilters(true)}
            </div>
            {runs.length === 0 || runsError ? (
              <div className="panel">
                <RunsPlaceholder {...placeholderProps} />
              </div>
            ) : (
              <RunsOverview
                view={runsView}
                runs={runs}
                tests={tests}
                selectedRunId={selectedRunId}
                onOpenRun={openRun}
                onOpenTests={() => setActiveTab('tests')}
              />
            )}
          </div>
        </main>
      )}

      {activeTab === 'tests' && (
        <TestsView
          tests={tests}
          loading={loadingTests}
          publicDemo={publicDemo}
          onRunTests={async (mode, optionalKey) => {
            const summary = await replaylabApi.runTests(mode, optionalKey);
            await fetchTests();
            const problem = summary.results.flatMap((r) => r.problems)[0];
            showToast(
              summary.failed === 0 ? 'ok' : 'err',
              problem ?? `${summary.passed} passed, ${summary.failed} failed`
            );
          }}
          onDeleteTest={requestDeleteTest}
        />
      )}

      {activeTab === 'overview' && (
        <OverviewView
          proxyBaseUrl={proxyBaseUrl}
          publicDemo={publicDemo}
          demoLoading={demoLoading}
          onOpenFailedRun={() => void openFailedSample()}
          onOpenSetup={() => setSetupOpen(true)}
          onOpenPrivacy={() => setActiveTab('privacy')}
          onOpenTerms={() => setActiveTab('terms')}
        />
      )}

      {(activeTab === 'privacy' || activeTab === 'terms') && (
        <LegalView
          mode={activeTab}
          onModeChange={setActiveTab}
          onBackToRuns={() => setActiveTab('runs')}
        />
      )}

      {paletteOpen && (
        <CommandPalette commands={buildCommands()} onClose={() => setPaletteOpen(false)} />
      )}

      {setupOpen && (
        <SetupGuide
          publicDemo={publicDemo}
          proxyBaseUrl={proxyBaseUrl}
          runs={allRuns}
          onOpenSample={() => {
            setSetupOpen(false);
            void openFailedSample();
          }}
          onOpenRun={(id) => {
            setSetupOpen(false);
            setFilter(NO_FILTER);
            openRun(id);
          }}
          onClose={() => setSetupOpen(false)}
        />
      )}

      {detail && replayStepIndex !== null && (
        <ReplayModal
          detail={detail}
          fromStepIndex={replayStepIndex}
          publicDemo={publicDemo}
          onClose={() => setReplayStepIndex(null)}
          onReplayComplete={handleReplayComplete}
          onSaveFixAsTest={(cmp) => {
            setReplayStepIndex(null);
            setSelectedRunId(cmp.replayedRun.id);
            setSaveTestTarget({
              stepIndex: cmp.replayedStep.stepIndex,
              overrideRunId: cmp.replayedRun.id,
              overrideRunName: cmp.replayedRun.name,
              overrideMessages: cmp.replayedStep.requestBody?.messages,
              overrideModel: cmp.replayedRun.model,
              overrideOutput: cmp.replayedOutputText,
            });
          }}
        />
      )}

      {detail && saveTestTarget !== null && (
        <SaveTestModal
          detail={detail}
          stepIndex={saveTestTarget.stepIndex}
          overrideRunId={saveTestTarget.overrideRunId}
          overrideRunName={saveTestTarget.overrideRunName}
          overrideMessages={saveTestTarget.overrideMessages}
          overrideModel={saveTestTarget.overrideModel}
          overrideOutput={saveTestTarget.overrideOutput}
          publicDemo={publicDemo}
          onClose={() => setSaveTestTarget(null)}
          onSaved={async (slug, exportedPath) => {
            setSaveTestTarget(null);
            await fetchTests();
            setActiveTab('tests');
            showToast(
              'ok',
              exportedPath ? `Saved & exported test ${slug}` : `Saved test ${slug}`
            );
          }}
        />
      )}

      {confirmAction && (
        <ConfirmModal
          title={
            confirmAction.kind === 'delete-run'
              ? 'Delete this run?'
              : confirmAction.kind === 'delete-test'
                ? 'Delete this CI test?'
                : 'Clear the sample runs?'
          }
          message={
            confirmAction.kind === 'delete-run'
              ? `"${confirmAction.label}" and all its recorded steps will be deleted. This cannot be undone.`
              : confirmAction.kind === 'delete-test'
                ? `"${confirmAction.label}" (${confirmAction.testSlug}) will be removed from Replaylab and from the tests folder. This cannot be undone.`
                : 'The sample runs will be removed. Runs that you recorded stay.'
          }
          confirmLabel={
            confirmAction.kind === 'clear-demo' ? 'Clear samples' : 'Delete'
          }
          busy={confirmBusy}
          onConfirm={() => void handleConfirmAction()}
          onCancel={() => {
            if (!confirmBusy) setConfirmAction(null);
          }}
        />
      )}
    </div>
  );
}
