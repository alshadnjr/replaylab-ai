import React from 'react';
import {
  ArrowCounterClockwise,
  ClockCounterClockwise,
  DownloadSimple,
  Flask,
  GitBranch,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import type { AgentStep, RunDetail } from '@replaylab-ai/shared';
import { RunSourceBadge, RunStatusBadge, StepKindBadge } from './StatusBadges';

interface RunTimelineProps {
  detail: RunDetail | null;
  loading: boolean;
  selectedStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  onSelectParentRun: (runId: string) => void;
  onExportRun: (runId: string) => void;
  onDeleteRun: (runId: string) => void;
  onOpenReplay: (stepIndex: number) => void;
  onOpenSaveTest: (stepIndex: number) => void;
}

function summarizeStep(step: AgentStep): string {
  if (step.errorMessage) return step.errorMessage;
  if (step.kind === 'tool_stub') {
    return `${step.toolResultName || 'tool'} -> ${(step.toolResultContent || '').slice(0, 90)}`;
  }
  if (step.toolCalls.length > 0) {
    return `Tool call: ${step.toolCalls.map((t) => t.function.name).join(', ')}`;
  }
  return step.assistantText?.trim().slice(0, 96) || '(empty response)';
}

export function RunTimeline({
  detail,
  loading,
  selectedStepIndex,
  onSelectStep,
  onSelectParentRun,
  onExportRun,
  onDeleteRun,
  onOpenReplay,
  onOpenSaveTest,
}: RunTimelineProps) {
  if (loading && !detail) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading run timeline"
        style={{ borderColor: 'var(--rl-border)' }}
        className="space-y-3 border-b p-5"
      >
        <div
          style={{ backgroundColor: 'var(--rl-hover)' }}
          className="h-5 w-72 rounded-[2px]"
        />
        <div
          style={{ backgroundColor: 'var(--rl-hover)' }}
          className="h-3 w-96 max-w-full rounded-[2px]"
        />
        <div className="space-y-2 pt-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                backgroundColor: 'var(--rl-surface)',
                borderColor: 'var(--rl-border)',
              }}
              className="h-9 rounded-[3px] border"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <ClockCounterClockwise
          size={28}
          className="mb-2 text-[var(--rl-muted)]"
          aria-hidden="true"
        />
        <h3 className="text-sm font-semibold text-[var(--rl-ink)]">
          Select a run to inspect its timeline
        </h3>
        <p className="mt-1 max-w-md text-xs text-[var(--rl-muted)]">
          Inspect each LLM turn, recorded tool output, and error, then turn any failed agent run
          into a repeatable CI test.
        </p>
      </div>
    );
  }

  const { run, steps } = detail;
  const maxStepLatency = Math.max(1, ...steps.map((s) => s.latencyMs));

  return (
    <div className="flex min-w-0 flex-col">
      {/* Run summary strip */}
      <div
        style={{
          backgroundColor: 'var(--rl-elevated)',
          borderColor: 'var(--rl-border)',
        }}
        className="border-b px-5 py-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 break-words text-base font-semibold text-[var(--rl-ink)]">
                {run.name}
              </h1>
              <RunStatusBadge status={run.status} />
              <RunSourceBadge source={run.source} />
            </div>

            <div className="tabular-nums mt-1.5 flex flex-wrap items-center gap-3 font-mono text-xs text-[var(--rl-muted)]">
              <span>{run.id}</span>
              <span>model: {run.model}</span>
              <span>{run.totalTokens} tokens</span>
              <span>{run.totalLatencyMs}ms total</span>
              {run.totalTokens > 0 && (
                <span>
                  {run.estimatedCostUsd > 0
                    ? `~$${run.estimatedCostUsd.toFixed(5)} est.`
                    : 'cost unknown'}
                </span>
              )}
              {run.parentRunId && (
                <button
                  type="button"
                  onClick={() => onSelectParentRun(run.parentRunId!)}
                  style={{ color: 'var(--rl-accent)' }}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 underline"
                >
                  <GitBranch size={12} aria-hidden="true" />
                  <span>
                    Forked from step {(run.forkedFromStepIndex ?? 0) + 1} of {run.parentRunId}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Primary value action highlighted right next to Replay */}
            <button
              type="button"
              onClick={() => onOpenSaveTest(selectedStepIndex)}
              style={{
                backgroundColor: 'var(--rl-accent)',
                color: 'var(--rl-accent-ink)',
                borderColor: 'var(--rl-accent)',
              }}
              className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3.5 py-2 text-xs font-medium hover:bg-[var(--rl-accent-hover)]"
            >
              <Flask size={13} aria-hidden="true" />
              <span>Turn into CI Test</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenReplay(selectedStepIndex)}
              style={{
                backgroundColor: 'var(--rl-surface)',
                borderColor: 'var(--rl-border-strong)',
                color: 'var(--rl-ink)',
              }}
              className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3.5 py-2 text-xs font-medium hover:bg-[var(--rl-hover)]"
            >
              <ArrowCounterClockwise size={13} aria-hidden="true" />
              <span>Replay from Step {selectedStepIndex + 1}</span>
            </button>

            <button
              type="button"
              onClick={() => onExportRun(run.id)}
              aria-label="Export run bundle"
              style={{
                backgroundColor: 'var(--rl-surface)',
                borderColor: 'var(--rl-border-strong)',
                color: 'var(--rl-ink)',
              }}
              className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3 py-2 text-xs font-medium hover:bg-[var(--rl-hover)]"
            >
              <DownloadSimple size={13} aria-hidden="true" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => onDeleteRun(run.id)}
              aria-label="Delete run"
              style={{
                backgroundColor: 'var(--rl-surface)',
                borderColor: 'var(--rl-border)',
                color: 'var(--rl-muted)',
              }}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px] border hover:border-[var(--rl-err)] hover:text-[var(--rl-err)]"
            >
              <Trash size={14} aria-hidden="true" />
            </button>
          </div>
        </div>

        {run.source === 'demo' && (
          <div
            style={{
              backgroundColor: 'var(--rl-warn-soft)',
              borderColor: 'var(--rl-warn)',
              color: 'var(--rl-warn)',
            }}
            className="mt-2.5 rounded-[2px] border px-3 py-1.5 font-mono text-xs"
          >
            {run.status === 'failed'
              ? 'SAMPLE: a made-up failed run, so you can try Replay without an API key.'
              : 'SAMPLE: a made-up healthy run, to compare with the failed ones.'}
          </div>
        )}

        {run.errorSummary && (
          <div
            style={{
              backgroundColor: 'var(--rl-err-soft)',
              borderColor: 'var(--rl-err)',
              color: 'var(--rl-err)',
            }}
            className="mt-2 flex items-center gap-2 rounded-[2px] border px-3 py-1.5 font-mono text-xs"
          >
            <Warning size={14} className="shrink-0" aria-hidden="true" />
            <span>{run.errorSummary}</span>
          </div>
        )}
      </div>

      {/* Step list rail */}
      <div
        style={{
          backgroundColor: 'var(--rl-bg)',
          borderColor: 'var(--rl-border)',
        }}
        className="border-b px-5 py-3"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="tabular-nums text-xs font-medium text-[var(--rl-muted)]">
            Execution Timeline ({steps.length} step{steps.length === 1 ? '' : 's'})
          </h2>
          <span className="flex items-center gap-2.5 font-mono text-xs text-[var(--rl-muted)]">
            <span>j / k step</span>
            <span>r replay</span>
          </span>
        </div>

        <ol className="space-y-1">
          {steps.map((step) => {
            const selected = step.stepIndex === selectedStepIndex;
            const widthPct = Math.max(4, Math.round((step.latencyMs / maxStepLatency) * 100));
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStep(step.stepIndex)}
                  aria-current={selected ? 'step' : undefined}
                  style={{
                    backgroundColor: selected ? 'var(--rl-elevated)' : 'var(--rl-surface)',
                    borderColor: selected ? 'var(--rl-accent)' : 'var(--rl-border)',
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[3px] border px-3 py-2 text-left hover:bg-[var(--rl-hover)]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      style={{
                        backgroundColor: 'var(--rl-bg)',
                        borderColor: 'var(--rl-border)',
                        color: 'var(--rl-ink)',
                      }}
                      className="tabular-nums flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border font-mono text-xs font-semibold"
                    >
                      {step.stepIndex + 1}
                    </span>
                    <StepKindBadge kind={step.kind} />
                    <span className="truncate font-mono text-xs text-[var(--rl-ink)]">
                      {summarizeStep(step)}
                    </span>
                  </div>

                  <div className="tabular-nums flex shrink-0 items-center gap-3 font-mono text-xs text-[var(--rl-muted)]">
                    <span className="hidden sm:inline">{step.totalTokens} tok</span>
                    <div className="hidden w-16 items-center md:flex" aria-hidden="true">
                      <div
                        style={{ backgroundColor: 'var(--rl-bg)' }}
                        className="h-1.5 flex-1 overflow-hidden rounded-[2px]"
                      >
                        <div
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor:
                              step.kind === 'error' ? 'var(--rl-err)' : 'var(--rl-accent)',
                          }}
                          className="h-full rounded-[2px]"
                        />
                      </div>
                    </div>
                    <span className="w-14 text-right">{step.latencyMs}ms</span>
                    <span
                      style={{
                        color: step.statusCode >= 400 ? 'var(--rl-err)' : 'var(--rl-ok)',
                      }}
                      className="w-8 text-right font-medium"
                    >
                      {step.statusCode}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
