import React from 'react';
import type { RunSource, RunStatus, StepKind } from '@rewind/shared';

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const styles: Record<RunStatus, string> = {
    completed:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    failed:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    running:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  };

  const dot: Record<RunStatus, string> = {
    completed: 'bg-emerald-500',
    failed: 'bg-rose-500',
    running: 'bg-amber-500 animate-pulse',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide ${styles[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot[status]}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function RunSourceBadge({ source }: { source: RunSource }) {
  if (source === 'demo') {
    return (
      <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-300">
        Sample
      </span>
    );
  }
  if (source === 'replay') {
    return (
      <span className="inline-flex items-center rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-teal-800 dark:border-teal-700/70 dark:bg-teal-950/60 dark:text-teal-300">
        Replay
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
      Proxy
    </span>
  );
}

export function StepKindBadge({ kind }: { kind: StepKind }) {
  const map: Record<StepKind, { label: string; cls: string }> = {
    llm: {
      label: 'LLM Turn',
      cls: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
    },
    tool_stub: {
      label: 'Recorded Tool',
      cls: 'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/80 dark:bg-teal-950/50 dark:text-teal-300',
    },
    error: {
      label: 'Error',
      cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300',
    },
  };
  const info = map[kind];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide ${info.cls}`}
    >
      {info.label}
    </span>
  );
}
