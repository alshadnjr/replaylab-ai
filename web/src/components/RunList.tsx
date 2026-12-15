import React, { useRef } from 'react';
import {
  ArrowsClockwise,
  Database,
  MagnifyingGlass,
  Terminal,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import { MAX_REPLAYLAB_BUNDLE_BYTES, type AgentRun } from '@replaylab-ai/shared';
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
  onImportBundle: (payload: unknown) => Promise<void>;
  onImportError: (message: string) => void;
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
  onImportBundle,
  onImportError,
  searchInputRef,
}: RunListProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_REPLAYLAB_BUNDLE_BYTES) {
      onImportError(
        `Bundle "${file.name}" exceeds ${Math.round(MAX_REPLAYLAB_BUNDLE_BYTES / (1024 * 1024))} MB limit.`
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      await onImportBundle(parsed);
    } catch (err) {
      onImportError(err instanceof Error ? err.message : 'Invalid .replaylab-bundle.json file');
    }
  };

  return (
    <aside
      aria-label="Captured agent runs"
      style={{
        backgroundColor: 'var(--rl-surface)',
        borderColor: 'var(--rl-border)',
      }}
      className="flex max-h-[38vh] w-full flex-col border-b lg:h-full lg:max-h-none lg:w-[340px] lg:max-w-[360px] lg:shrink-0 lg:border-b-0 lg:border-r"
    >
      <div
        style={{ borderColor: 'var(--rl-border)' }}
        className="space-y-2 border-b p-3"
      >
        <div className="flex items-center justify-between gap-1">
          <h2 className="tabular-nums text-xs font-medium text-[var(--rl-muted)]">
            Runs ({runs.length})
          </h2>
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              id="run-bundle-import"
              name="runBundleImport"
              type="file"
              accept=".json,.replaylab-bundle.json,application/json"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
              aria-label="Choose .replaylab-bundle.json file to import"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Import bundle"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[2px] px-2.5 text-xs text-[var(--rl-muted)] hover:bg-[var(--rl-hover)] hover:text-[var(--rl-ink)]"
            >
              <UploadSimple size={12} aria-hidden="true" />
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              aria-label="Refresh runs"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[2px] px-2.5 text-xs text-[var(--rl-muted)] hover:bg-[var(--rl-hover)] hover:text-[var(--rl-ink)]"
            >
              <ArrowsClockwise size={12} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--rl-muted)]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            id="run-search"
            name="runSearch"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter runs (/)"
            aria-label="Search captured runs"
            style={{
              backgroundColor: 'var(--rl-bg)',
              borderColor: 'var(--rl-border)',
              color: 'var(--rl-ink)',
            }}
            className="min-h-[44px] w-full rounded-[3px] border py-2 pl-8 pr-2.5 text-xs placeholder:text-[var(--rl-muted)] focus:border-[var(--rl-accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'failed', 'completed'] as const).map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => onStatusFilterChange(status)}
                style={{
                  backgroundColor: active ? 'var(--rl-accent-soft)' : 'var(--rl-bg)',
                  borderColor: active ? 'var(--rl-accent)' : 'var(--rl-border)',
                  color: active ? 'var(--rl-accent)' : 'var(--rl-muted)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-2.5 text-[11px] capitalize hover:text-[var(--rl-ink)]"
              >
                {status}
              </button>
            );
          })}
          <span
            style={{ borderColor: 'var(--rl-border)' }}
            className="mx-0.5 h-4 border-l"
            aria-hidden="true"
          />
          {(['all', 'proxy', 'replay', 'imported', 'demo'] as const).map((src) => {
            const active = sourceFilter === src;
            return (
              <button
                key={src}
                type="button"
                onClick={() => onSourceFilterChange(src)}
                style={{
                  backgroundColor: active ? 'var(--rl-elevated)' : 'var(--rl-bg)',
                  borderColor: active ? 'var(--rl-border-strong)' : 'var(--rl-border)',
                  color: active ? 'var(--rl-ink)' : 'var(--rl-muted)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-2.5 text-[11px] capitalize hover:text-[var(--rl-ink)]"
              >
                {src === 'demo' ? 'sample' : src}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading && runs.length === 0 ? (
          <div className="space-y-2 p-2.5" role="status" aria-busy="true" aria-label="Loading runs">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                style={{
                  backgroundColor: 'var(--rl-elevated)',
                  borderColor: 'var(--rl-border)',
                }}
                className="space-y-2 rounded-[3px] border p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    style={{ backgroundColor: 'var(--rl-hover)' }}
                    className="h-3 w-44 rounded-[2px]"
                  />
                  <div
                    style={{ backgroundColor: 'var(--rl-hover)' }}
                    className="h-3 w-14 rounded-[2px]"
                  />
                </div>
                <div
                  style={{ backgroundColor: 'var(--rl-hover)' }}
                  className="h-2.5 w-28 rounded-[2px]"
                />
                <div
                  style={{ backgroundColor: 'var(--rl-hover)' }}
                  className="h-2 w-36 rounded-[2px]"
                />
              </div>
            ))}
          </div>
        ) : error ? (
          <div
            style={{
              backgroundColor: 'var(--rl-err-soft)',
              borderColor: 'var(--rl-err)',
              color: 'var(--rl-err)',
            }}
            className="m-2.5 rounded-[3px] border p-3 text-xs"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <Warning size={14} aria-hidden="true" />
              <span>Failed to load traces</span>
            </div>
            <p className="mt-1">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              style={{
                backgroundColor: 'var(--rl-err)',
                color: 'var(--rl-bg)',
              }}
              className="mt-2 min-h-[44px] min-w-[44px] rounded-[3px] px-3 py-2 font-medium"
            >
              Retry
            </button>
          </div>
        ) : runs.length === 0 ? (
          <div
            style={{
              backgroundColor: 'var(--rl-elevated)',
              borderColor: 'var(--rl-border-strong)',
            }}
            className="m-2.5 rounded-[3px] border border-dashed p-4 text-xs"
          >
            <div className="flex items-center gap-1.5 font-semibold text-[var(--rl-ink)]">
              <Terminal size={14} style={{ color: 'var(--rl-accent)' }} aria-hidden="true" />
              <span>No runs match current filters</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-[var(--rl-muted)]">
              Point any OpenAI client <code className="font-mono">baseURL</code> to{' '}
              <code className="font-mono text-[var(--rl-ink)]">http://127.0.0.1:4100/v1</code> or
              load sample agent failures.
            </p>
            <button
              type="button"
              onClick={onLoadDemo}
              style={{
                backgroundColor: 'var(--rl-accent)',
                color: 'var(--rl-accent-ink)',
              }}
              className="mt-3 inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] px-4 py-2 text-xs font-medium hover:bg-[var(--rl-accent-hover)]"
            >
              <Database size={13} aria-hidden="true" />
              <span>Load Sample Failures</span>
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--rl-border)]">
            {runs.map((run) => {
              const selected = run.id === selectedRunId;
              return (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => onSelectRun(run.id)}
                    aria-current={selected ? 'true' : undefined}
                    style={{
                      backgroundColor: selected ? 'var(--rl-elevated)' : 'transparent',
                    }}
                    className="w-full px-3 py-2.5 text-left hover:bg-[var(--rl-hover)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        style={{
                          color: selected ? 'var(--rl-accent)' : 'var(--rl-ink)',
                        }}
                        className="line-clamp-1 text-xs font-semibold"
                      >
                        {run.name}
                      </span>
                      <RunStatusBadge status={run.status} />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <RunSourceBadge source={run.source} />
                      <span
                        style={{
                          backgroundColor: 'var(--rl-bg)',
                          borderColor: 'var(--rl-border)',
                          color: 'var(--rl-muted)',
                        }}
                        className="rounded-[2px] border px-1.5 py-0.5 font-mono text-[11px]"
                      >
                        {run.model}
                      </span>
                      {run.parentRunId && (
                        <span
                          style={{ color: 'var(--rl-accent)' }}
                          className="tabular-nums font-mono text-[11px]"
                        >
                          fork @{run.forkedFromStepIndex !== null ? run.forkedFromStepIndex + 1 : '?'}
                        </span>
                      )}
                    </div>

                    {run.errorSummary && (
                      <p
                        style={{ color: 'var(--rl-err)' }}
                        className="mt-1 line-clamp-1 font-mono text-[11px]"
                      >
                        {run.errorSummary}
                      </p>
                    )}

                    <div className="tabular-nums mt-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--rl-muted)]">
                      <span className="flex items-center gap-2.5">
                        <span>
                          {run.stepCount} step{run.stepCount === 1 ? '' : 's'}
                        </span>
                        <span>{run.totalTokens} tok</span>
                        <span>{run.totalLatencyMs}ms</span>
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
