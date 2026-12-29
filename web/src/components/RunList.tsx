import React from 'react';
import { Warning } from '@phosphor-icons/react';
import type { AgentRun } from '@replaylab-ai/shared';
import { RunSourceBadge, RunStatusBadge } from './StatusBadges';

interface RunListProps {
  runs: AgentRun[];
  hasAnyRuns: boolean;
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenSetup: () => void;
  onLoadDemo: () => void;
  demoLoading: boolean;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  return today
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Sample runs carry a "Sample" badge already. */
export function displayName(run: AgentRun): string {
  return run.source === 'demo' ? run.name.replace(/^\[Sample\]\s*/, '') : run.name;
}

/** What to show instead of runs: loading, an error, no runs yet, or no match. */
export function RunsPlaceholder({
  hasAnyRuns,
  loading,
  error,
  onRetry,
  onOpenSetup,
  onLoadDemo,
  demoLoading,
}: Omit<RunListProps, 'runs' | 'selectedRunId' | 'onSelectRun'>) {
  if (loading && !hasAnyRuns) {
    return (
      <div className="space-y-5 p-4" role="status" aria-busy="true" aria-label="Loading runs">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-2.5">
            <div className="h-3.5 w-3/4 rounded-chip bg-[var(--rl-hover)]" />
            <div className="h-3 w-2/5 rounded-chip bg-[var(--rl-hover)]" />
          </div>
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="m-4 text-sm">
        <div className="flex items-center gap-2 font-semibold text-[var(--rl-err)]">
          <Warning size={16} aria-hidden="true" />
          Runs could not be loaded
        </div>
        <p className="mt-1 text-[var(--rl-muted)]">{error}</p>
        <button type="button" onClick={onRetry} className="btn mt-3">
          Try again
        </button>
      </div>
    );
  }
  if (hasAnyRuns) {
    return (
      <p className="p-4 text-sm text-[var(--rl-muted)]">
        No run matches these filters. Clear them to see every run.
      </p>
    );
  }
  return (
    <div className="p-4 text-sm">
      <p className="text-base font-semibold">No runs yet</p>
      <p className="mt-1 text-[var(--rl-muted)]">
        Connect your agent and its next run appears here by itself.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onOpenSetup} className="btn btn-primary">
          Connect my agent
        </button>
        <button type="button" onClick={onLoadDemo} disabled={demoLoading} className="btn">
          {demoLoading ? 'Loading...' : 'Load samples'}
        </button>
      </div>
    </div>
  );
}

export function RunList({ runs, selectedRunId, onSelectRun, ...placeholder }: RunListProps) {
  if (runs.length === 0 || placeholder.error) return <RunsPlaceholder {...placeholder} />;

  return (
    <ul className="space-y-0.5 p-2">
      {runs.map((run) => {
        const selected = run.id === selectedRunId;
        return (
          <li key={run.id}>
            <button
              type="button"
              onClick={() => onSelectRun(run.id)}
              aria-current={selected ? 'true' : undefined}
              className={`rl-row w-full rounded-ctl px-3 py-3 text-left ${
                selected ? 'bg-[var(--rl-accent-soft)]' : 'hover:bg-[var(--rl-hover)]'
              }`}
            >
              <span className="flex items-start justify-between gap-3">
                <span className="line-clamp-2 text-sm font-medium">{displayName(run)}</span>
                <span className="shrink-0 font-mono text-xs leading-[1.375rem] tabular-nums text-[var(--rl-muted)]">
                  {formatTime(run.updatedAt)}
                </span>
              </span>
              {run.errorSummary && (
                <span className="mt-1 line-clamp-1 text-xs text-[var(--rl-err)]">
                  {run.errorSummary}
                </span>
              )}
              <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--rl-muted)]">
                <RunStatusBadge status={run.status} />
                <RunSourceBadge source={run.source} />
                <span className="font-mono tabular-nums">
                  {run.stepCount} {run.stepCount === 1 ? 'step' : 'steps'}
                </span>
                <span className="font-mono tabular-nums">{formatDuration(run.totalLatencyMs)}</span>
                {run.parentRunId && (
                  <span>
                    from step {run.forkedFromStepIndex !== null ? run.forkedFromStepIndex + 1 : '?'}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
