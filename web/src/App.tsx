import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRun, ChatMessage, ReplayComparison, RunDetail } from '@replaylab-ai/shared';
import { normalizeSearchQuery } from '@replaylab-ai/shared';
import { LoginRequiredError, replaylabApi, type RegressionTestListItem } from './api';
import { ConfirmModal } from './components/ConfirmModal';
import { HeaderBar } from './components/HeaderBar';
import { LegalView } from './components/LegalView';
import { LoginView } from './components/LoginView';
import { OverviewView } from './components/OverviewView';
import { ReplayModal } from './components/ReplayModal';
import { RunList } from './components/RunList';
import { RunTimeline } from './components/RunTimeline';
import { SaveTestModal } from './components/SaveTestModal';
import { StepInspector } from './components/StepInspector';
import { TestsView } from './components/TestsView';
import { REPOSITORY_URL } from './links';
import { formatRoute, parseRoute, type AppTab } from './route';

const REFRESH_MS = 3000;

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved =
      localStorage.getItem('replaylab-theme') || localStorage.getItem('rewind-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() => parseRoute(location.hash).tab);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(
    () => parseRoute(location.hash).runId
  );
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [tests, setTests] = useState<RegressionTestListItem[]>([]);
  const [loadingTests, setLoadingTests] = useState(false);
  const [publicDemo, setPublicDemo] = useState(false);
  const [needsLogin, setNeedsLogin] = useState(false);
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

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const latestRunsRequest = useRef(0);
  const fetchRuns = useCallback(async (options: { quiet?: boolean } = {}) => {
    const request = ++latestRunsRequest.current;
    if (!options.quiet) {
      setLoadingRuns(true);
      setRunsError(null);
    }
    try {
      const res = await replaylabApi.listRuns({
        status: statusFilter,
        source: sourceFilter,
        q: normalizeSearchQuery(searchQuery),
      });
      // A slow answer to an older search must not replace newer results.
      if (request !== latestRunsRequest.current) return;
      setRunsError(null);
      setRuns(res.runs);
      setSelectedRunId((prev) => {
        if (prev && res.runs.some((r) => r.id === prev)) return prev;
        // Failures are what people come here for, so open one first.
        return (res.runs.find((r) => r.status === 'failed') ?? res.runs[0])?.id ?? null;
      });
    } catch (err) {
      if (request !== latestRunsRequest.current) return;
      if (err instanceof LoginRequiredError) setNeedsLogin(true);
      setRunsError(err instanceof Error ? err.message : 'Unable to reach Replaylab server');
    } finally {
      if (request === latestRunsRequest.current) setLoadingRuns(false);
    }
  }, [statusFilter, sourceFilter, searchQuery]);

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
    if (publicDemo || needsLogin || activeTab !== 'runs') return;
    const timer = setInterval(() => {
      if (!document.hidden) void fetchRuns({ quiet: true });
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [publicDemo, needsLogin, activeTab, fetchRuns]);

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
  const shownRunId = useRef<string | null>(null);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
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
  }, [selectedRunId, selectedUpdatedAt, showToast]);

  const stepsCount = detail?.steps.length ?? 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      // Leave browser shortcuts such as Ctrl+R alone, and do nothing behind a dialog.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (confirmAction || replayStepIndex !== null || saveTestTarget !== null) return;

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        setActiveTab('runs');
        setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }
      if (inInput) return;

      if (e.key === 't') {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if ((e.key === 'j' || e.key === 'ArrowDown') && stepsCount > 0 && activeTab === 'runs') {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.min(stepsCount - 1, i + 1));
      } else if ((e.key === 'k' || e.key === 'ArrowUp') && stepsCount > 0 && activeTab === 'runs') {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'r' && detail && activeTab === 'runs') {
        e.preventDefault();
        setReplayStepIndex(selectedStepIndex);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepsCount, detail, replayStepIndex, saveTestTarget, selectedStepIndex, activeTab, confirmAction]);

  const hasDemoRuns = useMemo(() => runs.some((r) => r.source === 'demo'), [runs]);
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
          showToast('ok', 'Cleared sample failure traces');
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
    async (comparison: ReplayComparison) => {
      showToast('ok', `Forked replay run ${comparison.replayedRun.id}`);
      await fetchRuns();
    },
    [fetchRuns, showToast]
  );

  const handleLoadDemo = useCallback(async () => {
    setDemoLoading(true);
    try {
      const res = await replaylabApi.seedDemo();
      await Promise.all([fetchRuns(), fetchTests()]);
      showToast('ok', `Loaded ${res.seededRuns} labelled sample failure runs`);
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
        showToast('ok', `Imported trace ${imported.run.id} (${imported.steps.length} steps)`);
      } catch (err) {
        showToast('err', err instanceof Error ? err.message : 'Import failed');
      }
    },
    [fetchRuns, showToast]
  );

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

  return (
    <div
      style={{
        backgroundColor: 'var(--rl-bg)',
        color: 'var(--rl-ink)',
      }}
      className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden"
    >
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        testCount={tests.length}
        hasDemoRuns={hasDemoRuns}
        demoLoading={demoLoading}
        onLoadDemo={() => void handleLoadDemo()}
        onClearDemo={() => setConfirmAction({ kind: 'clear-demo' })}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        proxyBaseUrl={proxyBaseUrl}
        publicDemo={publicDemo}
      />

      {publicDemo && (
        <p
          style={{
            borderColor: 'var(--rl-border)',
            backgroundColor: 'var(--rl-accent-soft)',
          }}
          className="border-b px-4 py-2 text-xs"
        >
          <strong>Public demo with sample data.</strong> Nothing here calls a model or takes API
          keys, and your changes stay in this browser tab.{' '}
          <a
            href={`${REPOSITORY_URL}#quickstart`}
            className="inline-block font-medium text-[var(--rl-accent)] underline"
          >
            Run Replaylab on your computer
          </a>{' '}
          to record your own agents.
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
          className="rl-toast-enter fixed bottom-4 right-4 z-50 rounded-[3px] border px-3.5 py-2 font-mono text-xs font-medium"
        >
          {toast.text}
        </div>
      )}

      {activeTab === 'runs' && (
        <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <RunList
            runs={runs}
            selectedRunId={selectedRunId}
            onSelectRun={setSelectedRunId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            statusFilter={statusFilter}
            onStatusFilterChange={setStatusFilter}
            sourceFilter={sourceFilter}
            onSourceFilterChange={setSourceFilter}
            loading={loadingRuns}
            error={runsError}
            onRetry={() => void fetchRuns()}
            publicDemo={publicDemo}
            onLoadDemo={() => void handleLoadDemo()}
            onImportBundle={handleImportBundle}
            onImportError={(msg) => showToast('err', msg)}
            searchInputRef={searchInputRef}
          />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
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
          testCount={tests.length}
          hasDemoRuns={hasDemoRuns}
          demoLoading={demoLoading}
          onOpenTraces={() => setActiveTab('runs')}
          onOpenTests={() => setActiveTab('tests')}
          onLoadDemo={() => void handleLoadDemo()}
          onOpenPrivacy={() => setActiveTab('privacy')}
          onOpenTerms={() => setActiveTab('terms')}
        />
      )}

      {(activeTab === 'privacy' || activeTab === 'terms') && (
        <LegalView
          mode={activeTab}
          onModeChange={setActiveTab}
          onBackToTraces={() => setActiveTab('runs')}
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
              ? 'Delete Trace Run'
              : confirmAction.kind === 'delete-test'
                ? 'Delete CI Regression Test'
                : 'Clear Labelled Sample Data'
          }
          message={
            confirmAction.kind === 'delete-run'
              ? `Permanently delete trace "${confirmAction.label}" (${confirmAction.runId}) and all recorded steps from local storage?`
              : confirmAction.kind === 'delete-test'
                ? `Remove regression test "${confirmAction.label}" (${confirmAction.testSlug}) from SQLite and disk?`
                : 'Remove all seeded labelled sample runs from local storage? Any live captured traces remain untouched.'
          }
          confirmLabel={
            confirmAction.kind === 'clear-demo' ? 'Clear Samples' : 'Delete Permanently'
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
