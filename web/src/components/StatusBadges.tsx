import React from 'react';
import type { RunSource, RunStatus, StepKind } from '@replaylab-ai/shared';

type Tone = 'ok' | 'err' | 'warn' | 'accent' | 'plain';

const TONES: Record<Tone, string> = {
  ok: 'bg-[var(--rl-ok-soft)] text-[var(--rl-ok)]',
  err: 'bg-[var(--rl-err-soft)] text-[var(--rl-err)]',
  warn: 'bg-[var(--rl-warn-soft)] text-[var(--rl-warn)]',
  accent: 'bg-[var(--rl-accent-soft)] text-[var(--rl-accent)]',
  plain: 'bg-[var(--rl-hover)] text-[var(--rl-ink)]',
};

function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-chip px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const STATUS: Record<RunStatus, { tone: Tone; label: string }> = {
  completed: { tone: 'ok', label: 'Completed' },
  failed: { tone: 'err', label: 'Failed' },
  running: { tone: 'warn', label: 'Running' },
};

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const { tone, label } = STATUS[status];
  return (
    <Badge tone={tone}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </Badge>
  );
}

const SOURCE: Record<RunSource, { tone: Tone; label: string }> = {
  demo: { tone: 'warn', label: 'Sample' },
  replay: { tone: 'accent', label: 'Replay' },
  imported: { tone: 'plain', label: 'Imported' },
  proxy: { tone: 'plain', label: 'Recorded' },
};

export function RunSourceBadge({ source }: { source: RunSource }) {
  const { tone, label } = SOURCE[source];
  return <Badge tone={tone}>{label}</Badge>;
}

const KIND: Record<StepKind, { tone: Tone; label: string }> = {
  llm: { tone: 'plain', label: 'Model' },
  tool_stub: { tone: 'accent', label: 'Tool' },
  error: { tone: 'err', label: 'Error' },
};

export function StepKindBadge({ kind }: { kind: StepKind }) {
  const { tone, label } = KIND[kind];
  return <Badge tone={tone}>{label}</Badge>;
}
