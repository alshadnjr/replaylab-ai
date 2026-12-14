import React from 'react';
import { AlertCircle, Database, RefreshCw, Search, Terminal } from 'lucide-react';
import type { AgentRun } from '@rewind/shared';
import { RunSourceBadge, RunStatusBadge } from './StatusBadges';

interface RunListProps {
  runs: AgentRun[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: string;
  onStatusFilterChange: (s: string) => void;
  sourceFilter: string;
  onSourceFilterChange: (s: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onLoadDemo: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function RunList({
  runs,
  selectedRunId,
  onSelectRun,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  sourceFilter,
  onSourceFilterChange,
  loading,
  error,
  onRetry,
  onLoadDemo,
  searchInputRef,
}: RunListProps) {
  return (
    <aside
      aria-label="Captured agent runs"
      className="flex h-full w-full flex-col border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#10131A] lg:w-96 lg:shrink-0 lg:border-b-0 lg:border-r"
    >
      <div className="space-y-2.5 border-b border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Captured Runs ({runs.length})
          </h2>
          <button
            type="button"
            onClick={onRetry}
            aria-label="Refresh runs"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <RefreshCw size={12} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter runs, models, errors... (/)"
            aria-label="Search captured runs"
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'failed', 'completed'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => onStatusFilterChange(status)}
              className={`rounded px-2 py-0.5 font-mono text-[11px] capitalize transition-colors ${
                statusFilter === status
                  ? 'bg-slate-900 text-white dark:bg-teal-500/20 dark:text-teal-300 dark:ring-1 dark:ring-teal-500/40'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {status}
            </button>
          ))}
          <span className="mx-0.5 border-l border-slate-200 dark:border-slate-700" />
          {(['all', 'proxy', 'replay', 'demo'] as const).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => onSourceFilterChange(src)}
              className={`rounded px-2 py-0.5 font-mono text-[11px] capitalize transition-colors ${
                sourceFilter === src
                  ? 'bg-slate-900 text-white dark:bg-slate-700 dark:text-slate-100'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {src === 'demo' ? 'sample' : src}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loading && runs.length === 0 ? (
          <div className="space-y-2 p-2" role="status" aria-live="polite">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-md border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-800/40"
              />
            ))}
          </div>
        ) : error ? (
          <div className="m-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertCircle size={14} />
              <span>Failed to load traces</span>
            </div>
            <p className="mt-1 text-rose-700 dark:text-rose-300">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
            >
              Retry
            </button>
          </div>
        ) : runs.length === 0 ? (
          <div className="m-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs dark:border-slate-700 dark:bg-[#0B0D11]">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Terminal size={14} className="text-teal-600 dark:text-teal-400" />
              <span>No runs match filters</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-slate-400">
              Point any OpenAI SDK client to{' '}
              <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                http://127.0.0.1:4100/v1
              </code>{' '}
              or load realistic sample agent failures.
            </p>
            <button
              type="button"
              onClick={onLoadDemo}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
            >
              <Database size={13} />
              <span>Load Sample Failures (No API Key)</span>
            </button>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {runs.map((run) => {
              const selected = run.id === selectedRunId;
              return (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRun(run.id)}
                    aria-current={selected ? 'true' : undefined}
                    className={`w-full rounded-md border p-3 text-left transition-colors ${
                      selected
                        ? 'border-teal-500 bg-teal-50/70 dark:border-teal-500/70 dark:bg-teal-950/25'
                        : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#131720] dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {run.name}
                      </span>
                      <RunStatusBadge status={run.status} />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <RunSourceBadge source={run.source} />
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {run.model}
                      </span>
                      {run.parentRunId && (
                        <span className="font-mono text-[10px] text-teal-700 dark:text-teal-400">
                          fork @{run.forkedFromStepIndex !== null ? run.forkedFromStepIndex + 1 : '?'}
                        </span>
                      )}
                    </div>

                    {run.errorSummary && (
                      <p className="mt-1.5 line-clamp-1 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                        {run.errorSummary}
                      </p>
                    )}

                    <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      <span>
                        {run.stepCount} step{run.stepCount === 1 ? '' : 's'} · {run.totalTokens} tok ·{' '}
                        {run.totalLatencyMs}ms
                      </span>
                      <span>{formatTime(run.updatedAt)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
