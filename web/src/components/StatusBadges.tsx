import React from 'react';
import type { RunSource, RunStatus, StepKind } from '@replaylab-ai/shared';

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const styles: Record<RunStatus, React.CSSProperties> = {
    completed: {
      color: 'var(--rl-ok)',
      backgroundColor: 'var(--rl-ok-soft)',
      borderColor: 'var(--rl-ok)',
    },
    failed: {
      color: 'var(--rl-err)',
      backgroundColor: 'var(--rl-err-soft)',
      borderColor: 'var(--rl-err)',
    },
    running: {
      color: 'var(--rl-warn)',
      backgroundColor: 'var(--rl-warn-soft)',
      borderColor: 'var(--rl-warn)',
    },
  };

  return (
    <span
      style={styles[status]}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide"
    >
      <span
        style={{ backgroundColor: 'currentColor' }}
        className="h-1.5 w-1.5 rounded-[1px]"
        aria-hidden="true"
      />
      {status}
    </span>
  );
}

export function RunSourceBadge({ source }: { source: RunSource }) {
  if (source === 'demo') {
    return (
      <span
        style={{
          color: 'var(--rl-warn)',
          backgroundColor: 'var(--rl-warn-soft)',
          borderColor: 'var(--rl-warn)',
        }}
        className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider"
      >
        Sample
      </span>
    );
  }
  if (source === 'replay') {
    return (
      <span
        style={{
          color: 'var(--rl-accent)',
          backgroundColor: 'var(--rl-accent-soft)',
          borderColor: 'var(--rl-accent)',
        }}
        className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider"
      >
        Replay
      </span>
    );
  }
  return (
    <span
      style={{
        color: 'var(--rl-muted)',
        backgroundColor: 'var(--rl-surface)',
        borderColor: 'var(--rl-border)',
      }}
      className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider"
    >
      Proxy
    </span>
  );
}

export function StepKindBadge({ kind }: { kind: StepKind }) {
  const styles: Record<StepKind, { label: string; style: React.CSSProperties }> = {
    llm: {
      label: 'LLM Turn',
      style: {
        color: 'var(--rl-ink)',
        backgroundColor: 'var(--rl-surface)',
        borderColor: 'var(--rl-border-strong)',
      },
    },
    tool_stub: {
      label: 'Tool Stub',
      style: {
        color: 'var(--rl-accent)',
        backgroundColor: 'var(--rl-accent-soft)',
        borderColor: 'var(--rl-accent)',
      },
    },
    error: {
      label: 'Error',
      style: {
        color: 'var(--rl-err)',
        backgroundColor: 'var(--rl-err-soft)',
        borderColor: 'var(--rl-err)',
      },
    },
  };
  const info = styles[kind];
  return (
    <span
      style={info.style}
      className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide"
    >
      {info.label}
    </span>
  );
}
