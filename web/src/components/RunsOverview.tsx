import React, { useState } from 'react';
import { CaretDown, CaretUp } from '@phosphor-icons/react';
import type { AgentRun, RunStatus } from '@replaylab-ai/shared';
import type { RegressionTestListItem } from '../api';
import { displayName, formatDuration, formatTime } from './RunList';
import { RunSourceBadge, RunStatusBadge } from './StatusBadges';

interface RunsOverviewProps {
  view: 'table' | 'board';
  runs: AgentRun[];
  tests: RegressionTestListItem[];
  selectedRunId: string | null;
  onOpenRun: (runId: string) => void;
  onOpenTests: () => void;
}

type SortKey = 'name' | 'status' | 'model' | 'stepCount' | 'totalTokens' | 'totalLatencyMs' | 'updatedAt';

const COLUMNS: Array<{ key: SortKey; label: string; numeric?: boolean }> = [
  { key: 'name', label: 'Run' },
  { key: 'status', label: 'Result' },
  { key: 'model', label: 'Model' },
  { key: 'stepCount', label: 'Steps', numeric: true },
  { key: 'totalTokens', label: 'Tokens', numeric: true },
  { key: 'totalLatencyMs', label: 'Time', numeric: true },
  { key: 'updatedAt', label: 'Last change', numeric: true },
];

const BOARD: Array<{ status: RunStatus; label: string }> = [
  { status: 'failed', label: 'Failed' },
  { status: 'running', label: 'Running' },
  { status: 'completed', label: 'Completed' },
];

/** Three small blocks: what failed, how long runs take, and what is protected by a test. */
function Blocks({ runs, tests, onOpenRun, onOpenTests }: Omit<RunsOverviewProps, 'view' | 'selectedRunId'>) {
  const failed = runs.filter((run) => run.status === 'failed');
  const trend = [...runs].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).slice(-24);
  const slowest = Math.max(1, ...trend.map((run) => run.totalLatencyMs));
  const failing = tests.filter((test) => test.lastResults?.some((result) => !result.passed)).length;
  const checked = tests.some((test) => test.lastResults?.length);
  const tested = new Set(tests.map((test) => test.spec.sourceRunId));
  const untested = failed.filter((run) => !tested.has(run.id));

  return (
    <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr_1fr]">
      <section className="panel p-4">
        <h2 className="text-sm font-semibold">Failed runs without a test</h2>
        {untested.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--rl-muted)]">None in this list.</p>
        ) : (
          <ul className="mt-1">
            {untested.slice(0, 5).map((run) => (
              <li key={run.id}>
                <button
                  type="button"
                  onClick={() => onOpenRun(run.id)}
                  className="rl-row -mx-2 flex min-h-[44px] w-[calc(100%+1rem)] items-center justify-between gap-4 rounded-ctl px-2 text-left text-sm hover:bg-[var(--rl-hover)]"
                >
                  <span className="truncate">{displayName(run)}</span>
                  <span className="shrink-0 font-mono text-xs text-[var(--rl-muted)]">
                    {formatTime(run.updatedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel flex flex-col p-4">
        <h2 className="text-sm font-semibold">Time per run</h2>
        <div
          role="img"
          aria-label={`Time of the last ${trend.length} runs. The slowest took ${formatDuration(slowest)}.`}
          className="mt-4 flex h-16 items-end gap-1 border-b border-[var(--rl-border-strong)]"
        >
          {trend.map((run) => (
            <span
              key={run.id}
              title={`${displayName(run)}: ${formatDuration(run.totalLatencyMs)}`}
              style={{
                height: `${Math.max(5, (run.totalLatencyMs / slowest) * 100)}%`,
                backgroundColor: run.status === 'failed' ? 'var(--rl-err)' : 'var(--rl-signal)',
              }}
              className="min-w-[4px] max-w-[22px] flex-1 rounded-t-[4px]"
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-[var(--rl-muted)]">
          Oldest to newest. The slowest took {formatDuration(slowest)}.
        </p>
      </section>

      <section className="panel flex flex-col items-start p-4">
        <h2 className="text-sm font-semibold">CI tests</h2>
        <p className="mt-2 flex-1 text-sm text-[var(--rl-muted)]">
          {tests.length === 0
            ? 'None saved yet. Open a failed run and turn it into a test.'
            : `${tests.length} saved. ${!checked ? 'Not checked yet.' : failing === 0 ? 'None failed at the last check.' : `${failing} failed at the last check.`}`}
        </p>
        {tests.length > 0 && (
          <button type="button" onClick={onOpenTests} className="link text-sm">
            Open the tests
          </button>
        )}
      </section>
    </div>
  );
}

function RunsTable({ runs, selectedRunId, onOpenRun }: Pick<RunsOverviewProps, 'runs' | 'selectedRunId' | 'onOpenRun'>) {
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'updatedAt', down: true });
  const sorted = [...runs].sort((a, b) => {
    const [x, y] = [a[sort.key], b[sort.key]];
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return sort.down ? -order : order;
  });

  return (
    <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Runs table">
      <table className="w-full min-w-[820px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-[var(--rl-border-strong)]">
            {COLUMNS.map(({ key, label, numeric }) => {
              const active = sort.key === key;
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={active ? (sort.down ? 'descending' : 'ascending') : undefined}
                  className={`px-2 font-medium ${numeric ? 'text-right' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => setSort({ key, down: active ? !sort.down : Boolean(numeric) })}
                    className={`inline-flex min-h-[44px] items-center gap-1 rounded-ctl px-2 text-xs font-medium ${
                      active ? 'text-[var(--rl-ink)]' : 'text-[var(--rl-muted)] hover:text-[var(--rl-ink)]'
                    }`}
                  >
                    {label}
                    {active &&
                      (sort.down ? (
                        <CaretDown size={12} aria-hidden="true" />
                      ) : (
                        <CaretUp size={12} aria-hidden="true" />
                      ))}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--rl-border)]">
          {sorted.map((run) => (
            <tr
              key={run.id}
              onClick={() => onOpenRun(run.id)}
              className={`cursor-pointer transition-colors duration-150 ${
                run.id === selectedRunId ? 'bg-[var(--rl-accent-soft)]' : 'hover:bg-[var(--rl-hover)]'
              }`}
            >
              <td className="px-4 py-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenRun(run.id);
                  }}
                  className="rl-row flex min-h-[44px] items-center gap-2.5 text-left font-medium"
                >
                  {displayName(run)}
                  <RunSourceBadge source={run.source} />
                </button>
              </td>
              <td className="px-4 py-2">
                <RunStatusBadge status={run.status} />
              </td>
              <td className="px-4 py-2 font-mono text-xs text-[var(--rl-muted)]">{run.model}</td>
              <td className="px-4 py-2 text-right font-mono text-xs tabular-nums">{run.stepCount}</td>
              <td className="px-4 py-2 text-right font-mono text-xs tabular-nums">{run.totalTokens}</td>
              <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs tabular-nums">
                {formatDuration(run.totalLatencyMs)}
              </td>
              <td className="whitespace-nowrap px-4 py-2 text-right font-mono text-xs tabular-nums text-[var(--rl-muted)]">
                {formatTime(run.updatedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunsBoard({ runs, selectedRunId, onOpenRun }: Pick<RunsOverviewProps, 'runs' | 'selectedRunId' | 'onOpenRun'>) {
  const columns = BOARD.filter(
    ({ status }) => status !== 'running' || runs.some((run) => run.status === 'running')
  );
  return (
    <div className="grid items-start gap-3 md:auto-cols-fr md:grid-flow-col">
      {columns.map(({ status, label }) => {
        const inColumn = runs.filter((run) => run.status === status);
        return (
          <section key={status} aria-label={label} className="panel p-2">
            <h2 className="flex items-baseline gap-2 px-2 pb-2 pt-1.5 text-sm font-semibold">
              {label}
              <span className="font-mono text-xs font-normal text-[var(--rl-muted)]">{inColumn.length}</span>
            </h2>
            <ul className="space-y-1.5">
              {inColumn.map((run) => (
                <li key={run.id}>
                  <button
                    type="button"
                    onClick={() => onOpenRun(run.id)}
                    aria-current={run.id === selectedRunId ? 'true' : undefined}
                    className={`rl-row w-full rounded-ctl border bg-[var(--rl-elevated)] p-3 text-left hover:border-[var(--rl-border-strong)] ${
                      run.id === selectedRunId ? 'border-[var(--rl-accent)]' : 'border-[var(--rl-border)]'
                    }`}
                  >
                    <span className="block text-sm font-medium">{displayName(run)}</span>
                    {run.errorSummary && (
                      <span className="mt-1 line-clamp-2 text-xs text-[var(--rl-err)]">
                        {run.errorSummary}
                      </span>
                    )}
                    <span className="mt-2 flex items-center gap-3 font-mono text-xs tabular-nums text-[var(--rl-muted)]">
                      <RunSourceBadge source={run.source} />
                      {formatDuration(run.totalLatencyMs)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {inColumn.length === 0 && (
              <p className="px-2 pb-3 text-sm text-[var(--rl-muted)]">No runs here.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** The same runs as a table or a board, with the summary blocks on top. */
export function RunsOverview({ view, ...props }: RunsOverviewProps) {
  return (
    <div className="space-y-3">
      <Blocks {...props} />
      {view === 'table' ? <RunsTable {...props} /> : <RunsBoard {...props} />}
    </div>
  );
}
