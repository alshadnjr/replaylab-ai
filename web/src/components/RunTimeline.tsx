import React from 'react';
import {
  AlertTriangle,
  Clock,
  FlaskConical,
  GitBranch,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { AgentStep, RunDetail } from '@rewind/shared';
import { RunSourceBadge, RunStatusBadge, StepKindBadge } from './StatusBadges';

interface RunTimelineProps {
  detail: RunDetail | null;
  loading: boolean;
  selectedStepIndex: number;
  onSelectStep: (stepIndex: number) => void;
  onSelectParentRun: (runId: string) => void;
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
  onDeleteRun,
  onOpenReplay,
  onOpenSaveTest,
}: RunTimelineProps) {
  if (loading && !detail) {
    return (
      <div className="flex flex-1 items-center justify-center p-8" role="status">
        <span className="font-mono text-xs text-slate-500">Loading timeline...</span>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <Clock size={28} className="mb-2 text-slate-400" />
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          Select a run to inspect its timeline
        </h3>
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
          Every OpenAI proxy turn, tool stub, token usage count, and error appears step-by-step so
          you can fork from any step and test fixes safely.
        </p>
      </div>
    );
  }

  const { run, steps } = detail;
  const maxStepLatency = Math.max(1, ...steps.map((s) => s.latencyMs));

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Run summary strip */}
      <div className="border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#10131A]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {run.name}
              </h1>
              <RunStatusBadge status={run.status} />
              <RunSourceBadge source={run.source} />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              <span>{run.id}</span>
              <span>model: {run.model}</span>
              <span>{run.totalTokens} tokens</span>
              <span>{run.totalLatencyMs}ms total</span>
              {run.estimatedCostUsd > 0 && <span>~${run.estimatedCostUsd.toFixed(5)} est.</span>}
              {run.parentRunId && (
                <button
                  type="button"
                  onClick={() => onSelectParentRun(run.parentRunId!)}
                  className="inline-flex items-center gap-1 text-teal-600 underline hover:text-teal-500 dark:text-teal-400"
                >
                  <GitBranch size={12} />
                  <span>
                    Forked from step {(run.forkedFromStepIndex ?? 0) + 1} of {run.parentRunId}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenReplay(selectedStepIndex)}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Replay from Step {selectedStepIndex + 1}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSaveTest(selectedStepIndex)}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161B24] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FlaskConical size={13} aria-hidden="true" />
              <span>Save as Test</span>
            </button>

            <button
              type="button"
              onClick={() => onDeleteRun(run.id)}
              aria-label="Delete run"
              className="inline-flex items-center justify-center rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {run.source === 'demo' && (
          <div className="mt-2.5 rounded border border-amber-200 bg-amber-50 px-3 py-1.5 font-mono text-[11px] text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-300">
            SAMPLE DEMO TRACE — Pre-loaded sample run for exploration (no API key required).
          </div>
        )}

        {run.errorSummary && (
          <div className="mt-2.5 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-1.5 font-mono text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
            <span>{run.errorSummary}</span>
          </div>
        )}
      </div>

      {/* Step list rail */}
      <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3 dark:border-slate-800 dark:bg-[#0D1016]">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Execution Timeline ({steps.length} step{steps.length === 1 ? '' : 's'})
          </h2>
          <span className="font-mono text-[10px] text-slate-400">
            Use j/k to navigate steps · r to replay
          </span>
        </div>

        <ol className="space-y-1.5">
          {steps.map((step) => {
            const selected = step.stepIndex === selectedStepIndex;
            const widthPct = Math.max(4, Math.round((step.latencyMs / maxStepLatency) * 100));
            return (
              <li key={step.id}>
                <button
                  type="button"
                  onClick={() => onSelectStep(step.stepIndex)}
                  aria-current={selected ? 'step' : undefined}
                  className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors ${
                    selected
                      ? 'border-teal-500 bg-white shadow-sm dark:border-teal-500/80 dark:bg-[#151A24]'
                      : 'border-slate-200 bg-white/70 hover:border-slate-300 dark:border-slate-800 dark:bg-[#12161F] dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {step.stepIndex + 1}
                    </span>
                    <StepKindBadge kind={step.kind} />
                    <span className="truncate font-mono text-xs text-slate-700 dark:text-slate-200">
                      {summarizeStep(step)}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="hidden sm:inline">{step.totalTokens} tok</span>
                    <div className="hidden w-16 items-center gap-1 md:flex">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            step.kind === 'error' ? 'bg-rose-500' : 'bg-teal-500'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                    <span className="w-14 text-right">{step.latencyMs}ms</span>
                    <span
                      className={`w-8 text-right ${
                        step.statusCode >= 400
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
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
