import React from 'react';
import { MagnifyingGlass, X } from '@phosphor-icons/react';
import type { AgentRun } from '@replaylab-ai/shared';

export interface RunFilter {
  status: string;
  source: string;
}

export const NO_FILTER: RunFilter = { status: 'all', source: 'all' };

const STATUSES: Array<[string, string]> = [
  ['all', 'All'],
  ['failed', 'Failed'],
  ['completed', 'Completed'],
  ['running', 'Running'],
];

const SOURCES: Array<[string, string]> = [
  ['proxy', 'Recorded'],
  ['replay', 'Replay'],
  ['imported', 'Imported'],
  ['demo', 'Sample'],
];

export function matchesFilter(run: AgentRun, { status, source }: RunFilter): boolean {
  return (status === 'all' || run.status === status) && (source === 'all' || run.source === source);
}

interface RunFiltersProps {
  allRuns: AgentRun[];
  shownCount: number;
  filter: RunFilter;
  onFilterChange: (filter: RunFilter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  wide?: boolean;
}

/** Search plus chips. Each number says how many runs you would get by choosing that chip. */
export function RunFilters({
  allRuns,
  shownCount,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  searchInputRef,
  wide = false,
}: RunFiltersProps) {
  const count = (change: Partial<RunFilter>) =>
    allRuns.filter((run) => matchesFilter(run, { ...filter, ...change })).length;
  const statuses = STATUSES.filter(
    ([id]) => id !== 'running' || filter.status === id || allRuns.some((run) => run.status === id)
  );
  const sources = SOURCES.filter(
    ([id]) => filter.source === id || allRuns.some((run) => run.source === id)
  );
  const isFiltered = filter.status !== 'all' || filter.source !== 'all' || searchQuery !== '';

  return (
    <div className={wide ? 'flex flex-wrap items-center gap-x-5 gap-y-3' : 'space-y-3'}>
      <div className={`relative ${wide ? 'w-full sm:w-72' : ''}`}>
        <MagnifyingGlass
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--rl-muted)]"
          aria-hidden="true"
        />
        <input
          ref={searchInputRef}
          id="run-search"
          name="runSearch"
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Find a run by name or text"
          aria-label="Search recorded runs"
          className="min-h-[44px] w-full rounded-ctl border border-[var(--rl-border)] bg-[var(--rl-elevated)] py-2 pl-9 pr-3 text-sm placeholder:text-[var(--rl-muted)] hover:border-[var(--rl-border-strong)]"
        />
      </div>

      <div role="group" aria-label="Filter by result" className="flex flex-wrap gap-1.5">
        {statuses.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter.status === id}
            onClick={() => onFilterChange({ ...filter, status: id })}
            className="chip"
          >
            {label}
            <span className="font-mono tabular-nums">{count({ status: id })}</span>
          </button>
        ))}
      </div>

      {(sources.length > 1 || filter.source !== 'all') && (
        <div role="group" aria-label="Filter by source" className="flex flex-wrap gap-1.5">
          {sources.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter.source === id}
              onClick={() => onFilterChange({ ...filter, source: filter.source === id ? 'all' : id })}
              className="chip"
            >
              {label}
              <span className="font-mono tabular-nums">{count({ source: id })}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-[28px] items-center justify-between gap-3 text-xs text-[var(--rl-muted)]">
        <span aria-live="polite" className="tabular-nums">
          {shownCount === 1 ? '1 run' : `${shownCount} runs`}
        </span>
        {isFiltered && (
          <button
            type="button"
            onClick={() => {
              onFilterChange(NO_FILTER);
              onSearchChange('');
            }}
            className="-my-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-ctl px-2 font-medium text-[var(--rl-accent)]"
          >
            <X size={14} aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
