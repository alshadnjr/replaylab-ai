import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  FlaskConical,
  KeyRound,
  Play,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import type { ChatMessage, ReplayComparison, RunDetail } from '@rewind/shared';
import { rewindApi } from '../api';
import { RunStatusBadge } from './StatusBadges';

interface ReplayModalProps {
  detail: RunDetail;
  fromStepIndex: number;
  onClose: () => void;
  onReplayComplete: (comparison: ReplayComparison) => void;
  onSaveFixAsTest: (comparison: ReplayComparison) => void;
}

const COMMON_MODELS = ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'];

export function ReplayModal({
  detail,
  fromStepIndex,
  onClose,
  onReplayComplete,
  onSaveFixAsTest,
}: ReplayModalProps) {
  const anchorStep =
    detail.steps[fromStepIndex]?.kind === 'tool_stub'
      ? detail.steps.slice(fromStepIndex + 1).find((s) => s.kind !== 'tool_stub') ||
        [...detail.steps.slice(0, fromStepIndex)].reverse().find((s) => s.kind !== 'tool_stub') ||
        detail.steps[fromStepIndex]
      : detail.steps[fromStepIndex];

  const [model, setModel] = useState(anchorStep?.model || detail.run.model);
  const [temperature, setTemperature] = useState<string>(
    anchorStep?.requestBody?.temperature !== undefined
      ? String(anchorStep.requestBody.temperature)
      : '0.2'
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    (anchorStep?.requestBody?.messages || []).map((m) => ({ ...m }))
  );
  const [tempApiKey, setTempApiKey] = useState('');
  const [simulateDemoFix, setSimulateDemoFix] = useState(detail.run.source === 'demo');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<ReplayComparison | null>(null);
  const [diffMode, setDiffMode] = useState<'split' | 'unified'>('split');

  const recordedTools = detail.steps
    .filter((s) => s.kind === 'tool_stub' || s.toolCalls.length > 0)
    .flatMap((s) => {
      if (s.kind === 'tool_stub') return [s.toolResultName || 'tool'];
      return s.toolCalls.map((t) => t.function.name);
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleMessageEdit = (idx: number, content: string) => {
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, content } : m)));
  };

  const handleRunReplay = async () => {
    setRunning(true);
    setError(null);
    try {
      const result = await rewindApi.replayRun(
        detail.run.id,
        {
          fromStepIndex,
          model,
          temperature: Number.isNaN(Number(temperature)) ? undefined : Number(temperature),
          editedMessages: messages,
          simulateDemoFix: detail.run.source === 'demo' && !tempApiKey.trim() && simulateDemoFix,
        },
        tempApiKey
      );
      setComparison(result);
      onReplayComplete(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Replay failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="replay-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#10131A]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2
              id="replay-modal-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Time-Travel Replay — Forking from Step {fromStepIndex + 1}
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {detail.run.name} ({detail.run.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replay modal"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-2">
          {/* Left: Prompt / Model Editor */}
          <div className="flex flex-col gap-4 border-b border-slate-200 p-5 lg:border-b-0 lg:border-r dark:border-slate-800">
            <div className="flex items-start gap-2 rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:border-teal-900/70 dark:bg-teal-950/35 dark:text-teal-200">
              <Wrench size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Safe Tool Replay:</strong> Real tools never execute during replay.{' '}
                {recordedTools.length > 0
                  ? `Recorded outputs (${Array.from(new Set(recordedTools)).join(', ')}) are injected automatically.`
                  : 'Any tool calls emitted will receive deterministic stub responses.'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Target Model
                </span>
                <input
                  list="rewind-models"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
                />
                <datalist id="rewind-models">
                  {COMMON_MODELS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>

              <label className="block">
                <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Temperature
                </span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
                />
              </label>
            </div>

            <div>
              <div className="mb-2 font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Edit Messages Before Step {fromStepIndex + 1}
              </div>
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0B0D11]"
                  >
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                      <span>
                        {msg.role}
                        {msg.name ? ` (${msg.name})` : ''}
                      </span>
                      <span>Message #{idx + 1}</span>
                    </div>
                    <textarea
                      rows={msg.role === 'system' ? 4 : 3}
                      value={msg.content ?? ''}
                      onChange={(e) => handleMessageEdit(idx, e.target.value)}
                      className="w-full rounded border border-slate-200 bg-white p-2 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-800 dark:bg-[#131720] dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0B0D11]">
              <label className="block">
                <span className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <KeyRound size={12} />
                  <span>Optional Temporary Upstream API Key (In-Memory Only)</span>
                </span>
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  placeholder="sk-... (optional if OPENAI_API_KEY is in server .env)"
                  className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#131720] dark:text-slate-100"
                />
              </label>

              {detail.run.source === 'demo' && !tempApiKey.trim() && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={simulateDemoFix}
                    onChange={(e) => setSimulateDemoFix(e.target.checked)}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  <span>
                    Simulate demo fix offline (no API key needed; labelled as simulated sample)
                  </span>
                </label>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 font-mono text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={running}
                onClick={handleRunReplay}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
              >
                <Play size={13} />
                <span>{running ? 'Replaying...' : 'Run Replay'}</span>
              </button>
            </div>
          </div>

          {/* Right: Side-by-Side Diff Result */}
          <div className="flex flex-col gap-3 bg-slate-50 p-5 dark:bg-[#0B0D11]">
            {!comparison ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Edit prompt or model on the left and click Run Replay
                </p>
                <p className="mt-1 max-w-sm text-[11px] text-slate-500 dark:text-slate-400">
                  Rewind compares the original outcome side-by-side against your forked replay and
                  tracks token and latency deltas.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#12161F]">
                  <div className="flex items-center gap-2">
                    <RunStatusBadge status={comparison.originalRun.status} />
                    <ArrowRight size={14} className="text-slate-400" />
                    <RunStatusBadge status={comparison.replayedRun.status} />
                  </div>
                  <div className="flex gap-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    <span>
                      tokens:{' '}
                      <strong
                        className={
                          comparison.tokenDelta <= 0 ? 'text-emerald-600 dark:text-emerald-400' : ''
                        }
                      >
                        {comparison.tokenDelta >= 0 ? `+${comparison.tokenDelta}` : comparison.tokenDelta}
                      </strong>
                    </span>
                    <span>
                      latency:{' '}
                      <strong
                        className={
                          comparison.latencyDeltaMs <= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : ''
                        }
                      >
                        {comparison.latencyDeltaMs >= 0
                          ? `+${comparison.latencyDeltaMs}ms`
                          : `${comparison.latencyDeltaMs}ms`}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    Output Diff
                  </span>
                  <div className="flex gap-1 rounded border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-[#12161F]">
                    <button
                      type="button"
                      onClick={() => setDiffMode('split')}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        diffMode === 'split'
                          ? 'bg-slate-900 text-white dark:bg-slate-700'
                          : 'text-slate-500'
                      }`}
                    >
                      Side-by-Side
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffMode('unified')}
                      className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                        diffMode === 'unified'
                          ? 'bg-slate-900 text-white dark:bg-slate-700'
                          : 'text-slate-500'
                      }`}
                    >
                      Line Diff
                    </button>
                  </div>
                </div>

                {diffMode === 'split' ? (
                  <div className="grid flex-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col rounded-md border border-rose-200 bg-white dark:border-rose-900/60 dark:bg-[#12161F]">
                      <div className="border-b border-rose-100 px-3 py-1.5 font-mono text-[11px] font-semibold text-rose-700 dark:border-rose-900/40 dark:text-rose-300">
                        Original ({comparison.originalRun.model})
                      </div>
                      <pre className="max-h-72 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                        {comparison.originalOutputText}
                      </pre>
                    </div>
                    <div className="flex flex-col rounded-md border border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-[#12161F]">
                      <div className="border-b border-emerald-100 px-3 py-1.5 font-mono text-[11px] font-semibold text-emerald-700 dark:border-emerald-900/40 dark:text-emerald-300">
                        Replayed ({comparison.replayedRun.model})
                      </div>
                      <pre className="max-h-72 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                        {comparison.replayedOutputText}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <div className="max-h-72 flex-1 overflow-auto rounded-md border border-slate-200 bg-white p-2 font-mono text-xs dark:border-slate-800 dark:bg-[#12161F]">
                    {comparison.diffLines.map((line, i) => (
                      <div
                        key={i}
                        className={`whitespace-pre-wrap break-words px-2 py-0.5 ${
                          line.type === 'added'
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : line.type === 'removed'
                            ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                        {line.text}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="font-mono text-[11px] text-slate-500">
                    Tool stubs injected: {comparison.injectedToolStubs.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSaveFixAsTest(comparison)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#181D27] dark:text-slate-100"
                  >
                    <FlaskConical size={13} />
                    <span>Save Fixed Run as Test</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
