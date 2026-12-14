import React, { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  KeyRound,
  Play,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { RegressionTestListItem } from '../api';

interface TestsViewProps {
  tests: RegressionTestListItem[];
  loading: boolean;
  onRunTests: (mode: 'offline' | 'live', optionalKey?: string) => Promise<void>;
  onDeleteTest: (id: string) => Promise<void>;
}

export function TestsView({ tests, loading, onRunTests, onDeleteTest }: TestsViewProps) {
  const [runningMode, setRunningMode] = useState<'offline' | 'live' | null>(null);
  const [tempKey, setTempKey] = useState('');

  const handleRun = async (mode: 'offline' | 'live') => {
    setRunningMode(mode);
    try {
      await onRunTests(mode, tempKey);
    } finally {
      setRunningMode(null);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 p-5 dark:bg-[#0B0D11]">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#10131A]">
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Saved Agent Regression Tests ({tests.length})
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Turn failed agent trajectories into repeatable assertions runnable locally and in CI.
            </p>
            <div className="mt-2 inline-flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-[#0B0D11] dark:text-slate-300">
              <Terminal size={12} className="text-teal-600 dark:text-teal-400" />
              <span>CLI: npm run test:regressions &nbsp;|&nbsp; rewind test --live</span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningMode !== null || tests.length === 0}
                onClick={() => handleRun('offline')}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#161B24] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Play size={13} />
                <span>
                  {runningMode === 'offline' ? 'Checking...' : 'Run Offline Baselines'}
                </span>
              </button>
              <button
                type="button"
                disabled={runningMode !== null || tests.length === 0}
                onClick={() => handleRun('live')}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <Play size={13} />
                <span>{runningMode === 'live' ? 'Running Live...' : 'Run Live Against LLM'}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <KeyRound size={12} className="text-slate-400" />
              <input
                type="password"
                value={tempKey}
                onChange={(e) => setTempKey(e.target.value)}
                placeholder="Optional API key for live run..."
                aria-label="Optional API key for live regression run"
                className="w-60 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {loading && tests.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center font-mono text-xs text-slate-500 dark:border-slate-800 dark:bg-[#10131A]">
            Loading regression tests...
          </div>
        ) : tests.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-[#10131A]">
            <FlaskConical size={28} className="mx-auto mb-2 text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No regression tests saved yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Open any run in the Traces tab, replay/fix it or inspect a failed step, and click{' '}
              <strong>Save as Test</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tests.map(({ spec, lastResults }) => {
              const allPassed = lastResults ? lastResults.every((r) => r.passed) : null;
              return (
                <article
                  key={spec.slug}
                  className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#10131A]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {spec.name}
                        </h3>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {spec.model}
                        </span>
                        {allPassed === true && (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <CheckCircle2 size={11} />
                            PASS
                          </span>
                        )}
                        {allPassed === false && (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                            <XCircle size={11} />
                            FAIL
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {spec.description}
                      </p>
                      <div className="mt-1.5 font-mono text-[11px] text-slate-400">
                        slug: {spec.slug} · stubs: {spec.recordedToolStubs.length}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteTest(spec.slug)}
                      aria-label={`Delete test ${spec.name}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {spec.assertions.map((a) => (
                      <span
                        key={a.id}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-[#0B0D11] dark:text-slate-300"
                      >
                        {a.type}
                        {a.value !== undefined && a.value !== '' ? `: ${a.value}` : ''}
                      </span>
                    ))}
                  </div>

                  {lastResults && (
                    <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 font-mono text-[11px] dark:border-slate-800">
                      {lastResults.map((res) => (
                        <div
                          key={res.ruleId}
                          className={`flex items-center gap-2 ${
                            res.passed
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          <span>{res.passed ? '[ok]' : '[x] '}</span>
                          <span>{res.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
