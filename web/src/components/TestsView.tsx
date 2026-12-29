import React, { useState } from 'react';
import { Check, Copy, Flask, Key, Play, Terminal, Trash } from '@phosphor-icons/react';
import { normalizeApiKeyInput } from '@replaylab-ai/shared';
import type { RegressionTestListItem } from '../api';

interface TestsViewProps {
  tests: RegressionTestListItem[];
  loading: boolean;
  publicDemo: boolean;
  onRunTests: (mode: 'offline' | 'live', optionalKey?: string) => Promise<void>;
  onDeleteTest: (id: string) => void | Promise<void>;
}

const CI_COMMAND = 'npm run replaylab -- test --agent "node your-agent.js"';

export function TestsView({
  tests,
  loading,
  publicDemo,
  onRunTests,
  onDeleteTest,
}: TestsViewProps) {
  const [runningMode, setRunningMode] = useState<'offline' | 'live' | null>(null);
  const [tempKey, setTempKey] = useState('');
  const [copiedCli, setCopiedCli] = useState(false);

  const handleRun = async (mode: 'offline' | 'live') => {
    setRunningMode(mode);
    try {
      await onRunTests(mode, normalizeApiKeyInput(tempKey));
    } finally {
      setRunningMode(null);
    }
  };

  const copyCli = async () => {
    try {
      await navigator.clipboard.writeText(CI_COMMAND);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <main className="flex-1 overflow-y-auto p-3">
      <div className="rl-panel-enter mx-auto max-w-5xl space-y-3">
        <div
          className="panel grid gap-6 p-5 sm:p-7 lg:grid-cols-[1.5fr_1fr]"
        >
          <div className="min-w-0">
            <h1 className="text-xl font-semibold">
              CI tests
            </h1>
            <p className="mt-2 max-w-[60ch] text-sm text-[var(--rl-muted)]">
              In CI, start your real agent with the command below. Replaylab plays back the
              recorded model replies, so it needs no API key, and it fails if your agent changes
              its prompts, skips a tool, crashes, or stops early.
            </p>
            <div
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-elevated)',
                color: 'var(--rl-ink)',
              }}
              className="mt-4 inline-flex max-w-full items-center gap-2 rounded-ctl border py-0.5 pl-3 pr-0.5 font-mono text-xs"
            >
              <Terminal size={12} style={{ color: 'var(--rl-accent)' }} aria-hidden="true" />
              <code className="break-all">{CI_COMMAND}</code>
              <button
                type="button"
                onClick={copyCli}
                aria-label="Copy CI regression command"
                style={{ color: 'var(--rl-muted)' }}
                className="ml-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip"
              >
                {copiedCli ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Copy size={12} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-col items-start gap-3 lg:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningMode !== null || tests.length === 0}
                onClick={() => handleRun('offline')}
                style={{
                  borderColor: 'var(--rl-border-strong)',
                  backgroundColor: 'var(--rl-elevated)',
                  color: 'var(--rl-ink)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl border px-3.5 py-2 text-xs font-medium disabled:opacity-50"
              >
                <Play size={13} aria-hidden="true" />
                <span>{runningMode === 'offline' ? 'Checking...' : 'Check saved answers'}</span>
              </button>
              {!publicDemo && (
                <button
                  type="button"
                  disabled={runningMode !== null || tests.length === 0}
                  onClick={() => handleRun('live')}
                  style={{
                    backgroundColor: 'var(--rl-cta)',
                    color: 'var(--rl-cta-ink)',
                  }}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl px-3.5 py-2 text-xs font-medium disabled:opacity-50"
                >
                  <Play size={13} weight="fill" aria-hidden="true" />
                  <span>{runningMode === 'live' ? 'Running...' : 'Run with the real model'}</span>
                </button>
              )}
            </div>
            {!publicDemo && (
              <div className="flex items-center gap-1.5">
                <Key size={12} style={{ color: 'var(--rl-muted)' }} aria-hidden="true" />
                <input
                  id="tests-upstream-key"
                  name="testsUpstreamApiKey"
                  type="password"
                  value={tempKey}
                  onChange={(e) => setTempKey(e.target.value)}
                  placeholder="Optional API key for live run"
                  aria-label="Optional API key for live regression run"
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="min-h-[44px] w-60 rounded-chip border px-2.5 py-2 font-mono text-xs"
                />
              </div>
            )}
            <p className="max-w-xs text-xs text-[var(--rl-muted)] lg:text-right">
              Checking saved answers cannot notice changes in your agent.
            </p>
          </div>
        </div>

        {loading && tests.length === 0 ? (
          <div role="status" aria-busy="true" aria-label="Loading regression tests" className="space-y-3">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                style={{
                  borderColor: 'var(--rl-border)',
                  backgroundColor: 'var(--rl-surface)',
                }}
                className="space-y-2.5 rounded-ctl border p-4"
              >
                <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-4 w-56 rounded-chip" />
                <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-3 w-80 max-w-full rounded-chip" />
                <div className="flex gap-2">
                  <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-5 w-24 rounded-chip" />
                  <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-5 w-24 rounded-chip" />
                </div>
              </div>
            ))}
          </div>
        ) : tests.length === 0 ? (
          <div
            className="panel p-10 text-center"
          >
            <Flask size={26} style={{ color: 'var(--rl-muted)' }} className="mx-auto mb-2" aria-hidden="true" />
            <h2 style={{ color: 'var(--rl-ink)' }} className="text-sm font-semibold">
              No tests saved yet
            </h2>
            <p
              style={{ color: 'var(--rl-muted)' }}
              className="mx-auto mt-1 max-w-md text-xs leading-relaxed"
            >
              Open a run, replay the step that failed, and choose{' '}
              <strong>Turn into CI Test</strong>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tests.map(({ spec, lastResults }) => {
              const allPassed = lastResults?.length ? lastResults.every((r) => r.passed) : null;
              return (
                <article
                  key={spec.slug}
                  className="panel p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold">
                          {spec.name}
                        </h2>
                        <span
                          style={{
                            borderColor: 'var(--rl-border)',
                            backgroundColor: 'var(--rl-surface)',
                            color: 'var(--rl-ink)',
                          }}
                          className="rounded-chip border px-1.5 py-0.5 font-mono text-xs"
                        >
                          {spec.model}
                        </span>
                        {allPassed === true && (
                          <span
                            style={{
                              borderColor: 'var(--rl-ok)',
                              backgroundColor: 'var(--rl-ok-soft)',
                              color: 'var(--rl-ok)',
                            }}
                            className="inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 font-mono text-xs font-semibold"
                          >
                            Passed
                          </span>
                        )}
                        {allPassed === false && (
                          <span
                            style={{
                              borderColor: 'var(--rl-err)',
                              backgroundColor: 'var(--rl-err-soft)',
                              color: 'var(--rl-err)',
                            }}
                            className="inline-flex items-center gap-1 rounded-chip border px-2 py-0.5 font-mono text-xs font-semibold"
                          >
                            Failed
                          </span>
                        )}
                      </div>
                      <p style={{ color: 'var(--rl-muted)' }} className="mt-1 text-xs">
                        {spec.description}
                      </p>
                      <div
                        style={{ color: 'var(--rl-muted)' }}
                        className="mt-1.5 font-mono text-xs tabular-nums"
                      >
                        {spec.slug}, {spec.recordedToolStubs.length} recorded tool {spec.recordedToolStubs.length === 1 ? 'result' : 'results'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteTest(spec.slug)}
                      aria-label={`Delete test ${spec.name}`}
                      style={{ color: 'var(--rl-muted)' }}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-chip"
                    >
                      <Trash size={14} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {spec.assertions.map((a) => (
                      <span
                        key={a.id}
                        style={{
                          borderColor: 'var(--rl-border)',
                          backgroundColor: 'var(--rl-surface)',
                          color: 'var(--rl-ink)',
                        }}
                        className="rounded-chip border px-2 py-0.5 font-mono text-xs"
                      >
                        {a.type}
                        {a.value !== undefined && a.value !== '' ? `: ${a.value}` : ''}
                      </span>
                    ))}
                  </div>

                  {lastResults && (
                    <div
                      style={{ borderColor: 'var(--rl-border)' }}
                      className="mt-3 space-y-1 border-t pt-2.5 font-mono text-xs"
                    >
                      {lastResults.map((res) => (
                        <div
                          key={res.ruleId}
                          style={{
                            color: res.passed ? 'var(--rl-ok)' : 'var(--rl-err)',
                          }}
                          className="flex items-center gap-2"
                        >
                          <span>{res.passed ? 'Pass' : 'Fail'}</span>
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
