import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRun, ChatMessage, ReplayComparison, RunDetail } from '@rewind/shared';
import { rewindApi, type RegressionTestListItem } from './api';
import { HeaderBar } from './components/HeaderBar';
import { RunList } from './components/RunList';
import { RunTimeline } from './components/RunTimeline';
import { StepInspector } from './components/StepInspector';
import { ReplayModal } from './components/ReplayModal';
import { SaveTestModal } from './components/SaveTestModal';
import { TestsView } from './components/TestsView';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('rewind-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'dark';
  });
  const [activeTab, setActiveTab] = useState<'runs' | 'tests'>('runs');
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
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
  const [replayStepIndex, setReplayStepIndex] = useState<number | null>(null);
  const [saveTestTarget, setSaveTestTarget] = useState<{
    stepIndex: number;
    overrideMessages?: ChatMessage[];
    overrideModel?: string;
  } | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('rewind-theme', theme);
  }, [theme]);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const fetchRuns = useCallback(async () => {
    setLoadingRuns(true);
    setRunsError(null);
    try {
      const res = await rewindApi.listRuns({
        status: statusFilter,
        source: sourceFilter,
        q: searchQuery,
      });
      setRuns(res.runs);
      setSelectedRunId((prev) => {
        if (prev && res.runs.some((r) => r.id === prev)) return prev;
        return res.runs[0]?.id ?? null;
      });
    } catch (err) {
      setRunsError(err instanceof Error ? err.message : 'Unable to reach Rewind server');
    } finally {
      setLoadingRuns(false);
    }
  }, [statusFilter, sourceFilter, searchQuery]);

  const fetchTests = useCallback(async () => {
    setLoadingTests(true);
    try {
      const res = await rewindApi.listTests();
      setTests(res.tests);
    } catch {
      // Non-fatal on initial load
    } finally {
      setLoadingTests(false);
    }
  }, []);

  useEffect(() => {
    void fetchRuns();
    void fetchTests();
  }, [fetchRuns, fetchTests]);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    rewindApi
      .getRun(selectedRunId)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setSelectedStepIndex(Math.max(0, res.steps.length - 1));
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
  }, [selectedRunId, showToast]);

  const stepsCount = detail?.steps.length ?? 0;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (inInput) return;

      if (e.key === 't') {
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if ((e.key === 'j' || e.key === 'ArrowDown') && stepsCount > 0) {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.min(stepsCount - 1, i + 1));
      } else if ((e.key === 'k' || e.key === 'ArrowUp') && stepsCount > 0) {
        e.preventDefault();
        setSelectedStepIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'r' && detail && replayStepIndex === null) {
        e.preventDefault();
        setReplayStepIndex(selectedStepIndex);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepsCount, detail, replayStepIndex, selectedStepIndex]);

  const hasDemoRuns = useMemo(() => runs.some((r) => r.source === 'demo'), [runs]);
  const selectedStep = detail?.steps.find((s) => s.stepIndex === selectedStepIndex) ?? detail?.steps[0];
  const proxyBaseUrl = `${window.location.protocol}//${window.location.hostname}:4100/v1`;

  const handleDeleteRun = async (id: string) => {
    try {
      await rewindApi.deleteRun(id);
      showToast('ok', `Deleted run ${id}`);
      await fetchRuns();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Delete failed');
    }
  };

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
      const res = await rewindApi.seedDemo();
      await Promise.all([fetchRuns(), fetchTests()]);
      showToast('ok', `Loaded ${res.seededRuns} sample failure runs (Demo Mode)`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to load demo traces');
    } finally {
      setDemoLoading(false);
    }
  }, [fetchRuns, fetchTests, showToast]);

  const handleClearDemo = useCallback(async () => {
    setDemoLoading(true);
    try {
      await rewindApi.clearDemo();
      await fetchRuns();
      showToast('ok', 'Cleared sample demo traces');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to clear demo traces');
    } finally {
      setDemoLoading(false);
    }
  }, [fetchRuns, showToast]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        testCount={tests.length}
        hasDemoRuns={hasDemoRuns}
        demoLoading={demoLoading}
        onLoadDemo={() => void handleLoadDemo()}
        onClearDemo={() => void handleClearDemo()}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        proxyBaseUrl={proxyBaseUrl}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 rounded-md border px-3.5 py-2 font-mono text-xs shadow-lg ${
            toast.kind === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      {activeTab === 'runs' ? (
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
            onRetry={fetchRuns}
            onLoadDemo={() => void handleLoadDemo()}
            searchInputRef={searchInputRef}
          />
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            <RunTimeline
              detail={detail}
              loading={loadingDetail}
              selectedStepIndex={selectedStepIndex}
              onSelectStep={setSelectedStepIndex}
              onSelectParentRun={setSelectedRunId}
              onDeleteRun={handleDeleteRun}
              onOpenReplay={(idx) => setReplayStepIndex(idx)}
              onOpenSaveTest={(idx) => setSaveTestTarget({ stepIndex: idx })}
            />
            {detail && <StepInspector step={selectedStep} />}
          </div>
        </main>
      ) : (
        <TestsView
          tests={tests}
          loading={loadingTests}
          onRunTests={async (mode, optionalKey) => {
            const summary = await rewindApi.runTests(mode, optionalKey);
            await fetchTests();
            showToast(
              summary.failed === 0 ? 'ok' : 'err',
              `Regression run: ${summary.passed} passed, ${summary.failed} failed`
            );
          }}
          onDeleteTest={async (id) => {
            await rewindApi.deleteTest(id);
            await fetchTests();
            showToast('ok', `Removed test ${id}`);
          }}
        />
      )}

      {detail && replayStepIndex !== null && (
        <ReplayModal
          detail={detail}
          fromStepIndex={replayStepIndex}
          onClose={() => setReplayStepIndex(null)}
          onReplayComplete={handleReplayComplete}
          onSaveFixAsTest={(cmp) => {
            setReplayStepIndex(null);
            setSelectedRunId(cmp.replayedRun.id);
            setSaveTestTarget({
              stepIndex: cmp.replayedStep.stepIndex,
              overrideMessages: cmp.replayedStep.requestBody?.messages,
              overrideModel: cmp.replayedRun.model,
            });
          }}
        />
      )}

      {detail && saveTestTarget !== null && (
        <SaveTestModal
          detail={detail}
          stepIndex={saveTestTarget.stepIndex}
          overrideMessages={saveTestTarget.overrideMessages}
          overrideModel={saveTestTarget.overrideModel}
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
    </div>
  );
}
