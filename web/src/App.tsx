import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRun, ChatMessage, ReplayComparison, RunDetail } from '@replaylab-ai/shared';
import { normalizeSearchQuery } from '@replaylab-ai/shared';
import { replaylabApi, type RegressionTestListItem } from './api';
import { ConfirmModal } from './components/ConfirmModal';
import { HeaderBar, type AppTab } from './components/HeaderBar';
import { LegalView } from './components/LegalView';
import { OverviewView } from './components/OverviewView';
import { ReplayModal } from './components/ReplayModal';
import { RunList } from './components/RunList';
import { RunTimeline } from './components/RunTimeline';
import { SaveTestModal } from './components/SaveTestModal';
import { StepInspector } from './components/StepInspector';
import { TestsView } from './components/TestsView';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved =
      localStorage.getItem('replaylab-theme') || localStorage.getItem('rewind-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return 'light';
  });
  const [activeTab, setActiveTab] = useState<AppTab>('runs');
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
  const [isServerless, setIsServerless] = useState(false);
  const [replayStepIndex, setReplayStepIndex] = useState<number | null>(null);
  const [saveTestTarget, setSaveTestTarget] = useState<{
    stepIndex: number;
    overrideRunId?: string;
    overrideRunName?: string;
    overrideMessages?: ChatMessage[];
    overrideModel?: string;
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

  const fetchRuns = useCallback(async () => {
    setLoadingRuns(true);
    setRunsError(null);
    try {
      const res = await replaylabApi.listRuns({
        status: statusFilter,
        source: sourceFilter,
        q: normalizeSearchQuery(searchQuery),
      });
      setRuns(res.runs);
      setSelectedRunId((prev) => {
        if (prev && res.runs.some((r) => r.id === prev)) return prev;
        return res.runs[0]?.id ?? null;
      });
    } catch (err) {
      setRunsError(err instanceof Error ? err.message : 'Unable to reach Replaylab server');
    } finally {
      setLoadingRuns(false);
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
    void fetchTests();
    replaylabApi
      .getHealth()
      .then((h) => setIsServerless(Boolean(h.serverless)))
      .catch(() => {});
  }, [fetchRuns, fetchTests]);

  useEffect(() => {
    if (!selectedRunId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    replaylabApi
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

      if (confirmAction) return;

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
      } else if (
        e.key === 'r' &&
        detail &&
        replayStepIndex === null &&
        saveTestTarget === null &&
        activeTab === 'runs'
      ) {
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
    window.location.port === '4101'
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
      />

      {isServerless && (
        <div
          style={{
            borderColor: 'var(--rl-border)',
            backgroundColor: 'var(--rl-warn-soft)',
            color: 'var(--rl-warn)',
          }}
          className="border-b px-4 py-1.5 text-xs"
        >
          Hosted Serverless Preview: traces and custom tests live in ephemeral instance{' '}
          <code className="font-mono text-[11px]">/tmp</code> storage. Run locally via CLI for
          persistent SQLite storage.
        </div>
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
            onRetry={fetchRuns}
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
          onRunTests={async (mode, optionalKey) => {
            const summary = await replaylabApi.runTests(mode, optionalKey);
            await fetchTests();
            showToast(
              summary.failed === 0 ? 'ok' : 'err',
              `Regression run: ${summary.passed} passed, ${summary.failed} failed`
            );
          }}
          onDeleteTest={requestDeleteTest}
        />
      )}

      {activeTab === 'overview' && (
        <OverviewView
          proxyBaseUrl={proxyBaseUrl}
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
