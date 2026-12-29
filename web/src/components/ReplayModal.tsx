import React, { useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowRight,
  CaretDown,
  CaretRight,
  Flask,
  Key,
  Play,
  Warning,
  Wrench,
  X,
} from '@phosphor-icons/react';
import type {
  ChatMessage,
  ReplayComparison,
  RunDetail,
  ToolStubOverride,
  ToolStubPreset,
} from '@replaylab-ai/shared';
import {
  TOOL_STUB_PRESETS,
  normalizeApiKeyInput,
  normalizeBoundedNumber,
  normalizeModelName,
} from '@replaylab-ai/shared';
import { replaylabApi } from '../api';
import { RunStatusBadge } from './StatusBadges';
import { Modal } from './Modal';

interface ReplayModalProps {
  detail: RunDetail;
  fromStepIndex: number;
  publicDemo: boolean;
  onClose: () => void;
  onReplayComplete: (comparison: ReplayComparison) => void;
  onSaveFixAsTest: (comparison: ReplayComparison) => void;
}

const COMMON_MODELS = [
  'gpt-6.3-astra',
  'gpt-6.2-sol',
  'gpt-6.1-terra',
  'gpt-6-luna',
  'claude-opus-5-6',
  'claude-sonnet-5-6',
];

interface EditableToolStub {
  toolName: string;
  originalOutput: string;
  output: string;
  preset: ToolStubPreset;
}

function collectInitialStubs(detail: RunDetail): EditableToolStub[] {
  const byName = new Map<string, EditableToolStub>();
  const toolNameByCallId = new Map<string, string>();

  for (const step of detail.steps) {
    for (const tc of step.toolCalls) {
      if (tc.id) toolNameByCallId.set(tc.id, tc.function.name);
    }
    if (step.kind === 'tool_stub' && step.toolResultContent !== null) {
      const name = step.toolResultName || 'tool';
      if (!byName.has(name)) {
        byName.set(name, {
          toolName: name,
          originalOutput: step.toolResultContent,
          output: step.toolResultContent,
          preset: 'custom',
        });
      }
    }
    for (const msg of step.requestBody?.messages || []) {
      if (msg.role === 'tool' && typeof msg.content === 'string') {
        const mapped = msg.tool_call_id ? toolNameByCallId.get(msg.tool_call_id) : undefined;
        const name = msg.name || mapped || 'tool';
        if (!byName.has(name)) {
          byName.set(name, {
            toolName: name,
            originalOutput: msg.content,
            output: msg.content,
            preset: 'custom',
          });
        }
      }
    }
    for (const tc of step.toolCalls) {
      if (tc.function.name && !byName.has(tc.function.name)) {
        byName.set(tc.function.name, {
          toolName: tc.function.name,
          originalOutput: '',
          output: '',
          preset: 'custom',
        });
      }
    }
  }

  return Array.from(byName.values());
}

const showAnswer = (marker: HTMLElement | null) => {
  if (marker && marker.getBoundingClientRect().top > window.innerHeight / 2) {
    marker.scrollIntoView({ block: 'start' });
  }
};

export function ReplayModal({
  detail,
  fromStepIndex,
  publicDemo,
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
      : ''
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
  const [editableStubs, setEditableStubs] = useState<EditableToolStub[]>(() =>
    collectInitialStubs(detail)
  );
  const [showStubEditor, setShowStubEditor] = useState<boolean>(
    () => detail.steps[fromStepIndex]?.kind === 'tool_stub'
  );

  const recordedTools = editableStubs.map((s) => s.toolName);
  const modifiedOverrides: ToolStubOverride[] = editableStubs
    .filter((s) => s.output !== s.originalOutput)
    .map((s) => ({
      toolName: s.toolName,
      output: s.output,
      preset: s.preset,
    }));

  const handleMessageEdit = (idx: number, content: string) => {
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, content } : m)));
  };

  const handleStubOutputChange = (toolName: string, output: string, preset: ToolStubPreset) => {
    setEditableStubs((prev) =>
      prev.map((s) => (s.toolName === toolName ? { ...s, output, preset } : s))
    );
  };

  const handleRunReplay = async () => {
    setRunning(true);
    setError(null);
    try {
      const cleanedKey = normalizeApiKeyInput(tempApiKey);
      const normalizedModel = normalizeModelName(model, anchorStep?.model || detail.run.model);
      const normalizedTemperature = normalizeBoundedNumber(temperature, { min: 0, max: 2 });
      const result = await replaylabApi.replayRun(
        detail.run.id,
        {
          fromStepIndex,
          model: normalizedModel,
          temperature: normalizedTemperature,
          editedMessages: messages,
          simulateDemoFix: detail.run.source === 'demo' && !cleanedKey && simulateDemoFix,
          ...(modifiedOverrides.length > 0 ? { toolStubOverrides: modifiedOverrides } : {}),
        },
        cleanedKey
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
    <Modal labelledBy="replay-modal-title" onClose={onClose}>
      <div
        style={{
          borderColor: 'var(--rl-border-strong)',
          backgroundColor: 'var(--rl-elevated)',
          color: 'var(--rl-ink)',
        }}
        className="rl-panel-enter flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-panel border"
      >
        <div
          style={{ borderColor: 'var(--rl-border)' }}
          className="flex items-center justify-between gap-2 border-b px-5 py-3"
        >
          <div className="min-w-0">
            <h2
              id="replay-modal-title"
              style={{ color: 'var(--rl-ink)' }}
              className="truncate text-sm font-semibold"
            >
              Fork &amp; Replay from Step {fromStepIndex + 1}
            </h2>
            <p
              style={{ color: 'var(--rl-muted)' }}
              className="mt-0.5 truncate font-mono text-xs"
            >
              {detail.run.name} ({detail.run.id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close replay modal"
            style={{ color: 'var(--rl-muted)' }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-y-auto lg:grid-cols-2">
          <div
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-bg)',
            }}
            className="flex flex-col gap-4 border-b p-5 lg:border-b-0 lg:border-r"
          >
            <div
              style={{
                borderColor: 'var(--rl-accent)',
                backgroundColor: 'var(--rl-accent-soft)',
                color: 'var(--rl-ink)',
              }}
              className="flex items-start gap-2 rounded-ctl border px-3 py-2 text-xs"
            >
              <Wrench
                size={14}
                style={{ color: 'var(--rl-accent)' }}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                <strong>Safe Tool Replay:</strong> Real tools never execute during replay.{' '}
                {recordedTools.length > 0
                  ? `Recorded outputs (${Array.from(new Set(recordedTools)).join(', ')}) are injected automatically.`
                  : 'Any tool calls emitted receive deterministic stub responses.'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label htmlFor="replay-model-input" className="block">
                <span style={{ color: 'var(--rl-muted)' }} className="mb-1 block text-xs font-medium">
                  Target model
                </span>
                <input
                  id="replay-model-input"
                  data-autofocus
                  name="targetModel"
                  list="replaylab-models"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="min-h-[44px] w-full rounded-ctl border px-3 py-2 font-mono text-xs"
                />
                <datalist id="replaylab-models">
                  {COMMON_MODELS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>

              <label htmlFor="replay-temperature-input" className="block">
                <span style={{ color: 'var(--rl-muted)' }} className="mb-1 block text-xs font-medium">
                  Temperature (blank keeps the recorded setting)
                </span>
                <input
                  id="replay-temperature-input"
                  name="temperature"
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="min-h-[44px] w-full rounded-ctl border px-3 py-2 font-mono text-xs tabular-nums"
                />
              </label>
            </div>

            <div>
              <div style={{ color: 'var(--rl-muted)' }} className="mb-2 text-xs font-medium">
                Edit messages before Step {fromStepIndex + 1}
              </div>
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    style={{
                      borderColor: 'var(--rl-border)',
                      backgroundColor: 'var(--rl-surface)',
                    }}
                    className="rounded-ctl border p-2.5"
                  >
                    <div
                      style={{ color: 'var(--rl-muted)' }}
                      className="mb-1 flex items-center justify-between font-mono text-xs font-medium capitalize"
                    >
                      <span>
                        {msg.role}
                        {msg.name ? ` (${msg.name})` : ''}
                      </span>
                      <span className="tabular-nums">Message #{idx + 1}</span>
                    </div>
                    <textarea
                      id={`replay-msg-${idx}`}
                      name={`message-${idx}`}
                      aria-label={`Message ${idx + 1} content`}
                      rows={msg.role === 'system' ? 4 : 3}
                      value={msg.content ?? ''}
                      onChange={(e) => handleMessageEdit(idx, e.target.value)}
                      style={{
                        borderColor: 'var(--rl-border)',
                        backgroundColor: 'var(--rl-elevated)',
                        color: 'var(--rl-ink)',
                      }}
                      className="w-full rounded-chip border p-2 font-mono text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            {editableStubs.length > 0 && (
              <div
                style={{
                  borderColor: 'var(--rl-border)',
                  backgroundColor: 'var(--rl-surface)',
                }}
                className="rounded-ctl border"
              >
                <button
                  type="button"
                  onClick={() => setShowStubEditor((prev) => !prev)}
                  aria-expanded={showStubEditor}
                  aria-controls="replay-tool-stubs-panel"
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium"
                >
                  <span className="inline-flex items-center gap-2">
                    {showStubEditor ? (
                      <CaretDown size={13} aria-hidden="true" />
                    ) : (
                      <CaretRight size={13} aria-hidden="true" />
                    )}
                    <span>Edit Tool Stub Outputs ({editableStubs.length})</span>
                  </span>
                  {modifiedOverrides.length > 0 ? (
                    <span
                      style={{
                        borderColor: 'var(--rl-warn)',
                        backgroundColor: 'var(--rl-warn-soft)',
                        color: 'var(--rl-warn)',
                      }}
                      className="rounded-chip border px-1.5 py-0.5 font-mono text-xs font-medium"
                    >
                      {modifiedOverrides.length} modified
                    </span>
                  ) : (
                    <span style={{ color: 'var(--rl-muted)' }} className="text-xs">
                      Data only
                    </span>
                  )}
                </button>

                {showStubEditor && (
                  <div
                    id="replay-tool-stubs-panel"
                    style={{ borderColor: 'var(--rl-border)' }}
                    className="space-y-3 border-t p-3"
                  >
                    <p style={{ color: 'var(--rl-muted)' }} className="text-xs">
                      Override any recorded tool output as plain data (real tools never execute).
                    </p>
                    {editableStubs.map((stub, idx) => {
                      const isModified = stub.output !== stub.originalOutput;
                      return (
                        <div
                          key={stub.toolName}
                          style={{
                            borderColor: isModified ? 'var(--rl-warn)' : 'var(--rl-border)',
                            backgroundColor: 'var(--rl-bg)',
                          }}
                          className="space-y-2 rounded-ctl border p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <label
                                htmlFor={`stub-override-${idx}`}
                                style={{ color: 'var(--rl-ink)' }}
                                className="font-mono text-xs font-semibold"
                              >
                                {stub.toolName}
                              </label>
                              {isModified && (
                                <span
                                  style={{
                                    borderColor: 'var(--rl-warn)',
                                    backgroundColor: 'var(--rl-warn-soft)',
                                    color: 'var(--rl-warn)',
                                  }}
                                  className="rounded-chip border px-1.5 py-0.5 font-mono text-xs"
                                >
                                  Modified
                                </span>
                              )}
                            </div>

                            {isModified && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStubOutputChange(
                                    stub.toolName,
                                    stub.originalOutput,
                                    'custom'
                                  )
                                }
                                style={{
                                  borderColor: 'var(--rl-border-strong)',
                                  backgroundColor: 'var(--rl-surface)',
                                  color: 'var(--rl-ink)',
                                }}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-chip border px-2.5 text-xs"
                              >
                                <ArrowCounterClockwise size={12} aria-hidden="true" />
                                <span>Reset</span>
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Stub presets for ${stub.toolName}`}>
                            {(['timeout', 'rate_limit', 'malformed_payload'] as const).map(
                              (presetKey) => {
                                const presetMeta = TOOL_STUB_PRESETS[presetKey];
                                const active =
                                  isModified &&
                                  stub.preset === presetKey &&
                                  stub.output === presetMeta.output;
                                return (
                                  <button
                                    key={presetKey}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                      handleStubOutputChange(
                                        stub.toolName,
                                        presetMeta.output,
                                        presetKey
                                      )
                                    }
                                    style={
                                      active
                                        ? {
                                            borderColor: 'var(--rl-accent)',
                                            backgroundColor: 'var(--rl-accent-soft)',
                                            color: 'var(--rl-accent)',
                                          }
                                        : {
                                            borderColor: 'var(--rl-border)',
                                            backgroundColor: 'var(--rl-surface)',
                                            color: 'var(--rl-muted)',
                                          }
                                    }
                                    className="min-h-[44px] min-w-[44px] whitespace-nowrap rounded-chip border px-2.5 text-xs font-medium hover:text-[var(--rl-ink)]"
                                  >
                                    {presetMeta.label}
                                  </button>
                                );
                              }
                            )}
                          </div>

                          <textarea
                            id={`stub-override-${idx}`}
                            name={`stubOverride-${stub.toolName}`}
                            aria-label={`Tool stub output for ${stub.toolName}`}
                            rows={3}
                            value={stub.output}
                            onChange={(e) =>
                              handleStubOutputChange(stub.toolName, e.target.value, 'custom')
                            }
                            style={{
                              borderColor: 'var(--rl-border)',
                              backgroundColor: 'var(--rl-elevated)',
                              color: 'var(--rl-ink)',
                            }}
                            className="w-full rounded-chip border p-2 font-mono text-xs"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
              }}
              hidden={publicDemo}
              className="space-y-2 rounded-ctl border p-3"
            >
              <label htmlFor="replay-upstream-key" className="block" hidden={publicDemo}>
                <span
                  style={{ color: 'var(--rl-muted)' }}
                  className="mb-1 flex items-center gap-1.5 text-xs font-medium"
                >
                  <Key size={12} aria-hidden="true" />
                  <span>Temporary upstream API key (in-memory only)</span>
                </span>
                <input
                  id="replay-upstream-key"
                  name="upstreamApiKey"
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  placeholder="Optional API key (uses server OPENAI_API_KEY if blank)"
                  autoComplete="off"
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="min-h-[44px] w-full rounded-chip border px-3 py-2 font-mono text-xs"
                />
              </label>

              {detail.run.source === 'demo' && !publicDemo && !normalizeApiKeyInput(tempApiKey) && (
                <label
                  htmlFor="replay-simulate-demo"
                  style={{ color: 'var(--rl-ink)' }}
                  className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-xs"
                >
                  <input
                    id="replay-simulate-demo"
                    name="simulateDemoFix"
                    type="checkbox"
                    checked={simulateDemoFix}
                    onChange={(e) => setSimulateDemoFix(e.target.checked)}
                    style={{ accentColor: 'var(--rl-accent)' }}
                    className="h-5 w-5"
                  />
                  <span>
                    Use the built-in sample answer (no model, no API key)
                  </span>
                </label>
              )}
            </div>

            {error && (
              <div
                style={{
                  borderColor: 'var(--rl-err)',
                  backgroundColor: 'var(--rl-err-soft)',
                  color: 'var(--rl-err)',
                }}
                className="flex items-start gap-2 rounded-chip border px-3 py-2 font-mono text-xs"
              >
                <Warning size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                style={{
                  borderColor: 'var(--rl-border-strong)',
                  backgroundColor: 'var(--rl-surface)',
                  color: 'var(--rl-ink)',
                }}
                className="min-h-[44px] min-w-[44px] rounded-ctl border px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={running}
                onClick={handleRunReplay}
                style={{
                  backgroundColor: 'var(--rl-cta)',
                  color: 'var(--rl-cta-ink)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                <Play size={13} weight="fill" aria-hidden="true" />
                <span>{running ? 'Replaying...' : 'Run Replay'}</span>
              </button>
            </div>
          </div>

          <div
            role="status"
            style={{ backgroundColor: 'var(--rl-surface)' }}
            className="flex flex-col gap-3 p-5"
          >
            {!comparison ? (
              <div
                style={{
                  borderColor: 'var(--rl-border-strong)',
                  backgroundColor: 'var(--rl-bg)',
                }}
                className="flex flex-1 flex-col items-center justify-center rounded-ctl border border-dashed p-8 text-center"
              >
                <p style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                  Edit the messages, then click Run Replay
                </p>
                <p
                  style={{ color: 'var(--rl-muted)' }}
                  className="mt-1.5 max-w-sm text-xs leading-relaxed"
                >
                  {detail.run.source === 'demo' && simulateDemoFix
                    ? 'This sample runs without a model. It knows one good fix and will tell you what to try.'
                    : 'You will see the old and new answers side by side. Real tools never run.'}
                </p>
              </div>
            ) : (
              <>
                {/* On a phone the answer starts below the form, so bring it into view. */}
                <span ref={showAnswer} />
                {comparison.simulation && (
                  <p
                    className={`rounded-ctl border px-3 py-2 text-xs ${
                      comparison.simulation.fixApplied
                        ? 'border-[var(--rl-ok)] bg-[var(--rl-ok-soft)]'
                        : 'border-[var(--rl-warn)] bg-[var(--rl-warn-soft)]'
                    }`}
                  >
                    {comparison.simulation.note}
                  </p>
                )}
                <div
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                  }}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-ctl border p-3"
                >
                  <div className="flex items-center gap-2">
                    <RunStatusBadge status={comparison.originalRun.status} />
                    <ArrowRight
                      size={14}
                      style={{ color: 'var(--rl-muted)' }}
                      aria-hidden="true"
                    />
                    <RunStatusBadge status={comparison.replayedRun.status} />
                  </div>
                  <div
                    style={{ color: 'var(--rl-muted)' }}
                    className="gap-3 font-mono text-xs tabular-nums [&:not([hidden])]:flex"
                    hidden={Boolean(comparison.simulation)}
                  >
                    <span>
                      tokens:{' '}
                      <strong
                        style={{
                          color: comparison.tokenDelta <= 0 ? 'var(--rl-ok)' : 'var(--rl-ink)',
                        }}
                      >
                        {comparison.tokenDelta >= 0
                          ? `+${comparison.tokenDelta}`
                          : comparison.tokenDelta}
                      </strong>
                    </span>
                    <span>
                      latency:{' '}
                      <strong
                        style={{
                          color: comparison.latencyDeltaMs <= 0 ? 'var(--rl-ok)' : 'var(--rl-ink)',
                        }}
                      >
                        {comparison.latencyDeltaMs >= 0
                          ? `+${comparison.latencyDeltaMs}ms`
                          : `${comparison.latencyDeltaMs}ms`}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span style={{ color: 'var(--rl-muted)' }} className="text-xs font-medium">
                    Output Diff
                  </span>
                  <div
                    style={{
                      borderColor: 'var(--rl-border)',
                      backgroundColor: 'var(--rl-bg)',
                    }}
                    className="flex gap-1 rounded-ctl border p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={diffMode === 'split'}
                      onClick={() => setDiffMode('split')}
                      style={
                        diffMode === 'split'
                          ? {
                              backgroundColor: 'var(--rl-cta)',
                              color: 'var(--rl-cta-ink)',
                            }
                          : { color: 'var(--rl-muted)' }
                      }
                      className="min-h-[44px] min-w-[44px] whitespace-nowrap rounded-chip px-3 font-mono text-xs font-medium"
                    >
                      Side-by-Side
                    </button>
                    <button
                      type="button"
                      aria-pressed={diffMode === 'unified'}
                      onClick={() => setDiffMode('unified')}
                      style={
                        diffMode === 'unified'
                          ? {
                              backgroundColor: 'var(--rl-cta)',
                              color: 'var(--rl-cta-ink)',
                            }
                          : { color: 'var(--rl-muted)' }
                      }
                      className="min-h-[44px] min-w-[44px] whitespace-nowrap rounded-chip px-3 font-mono text-xs font-medium"
                    >
                      Line Diff
                    </button>
                  </div>
                </div>

                {comparison.modifiedToolStubs && comparison.modifiedToolStubs.length > 0 && (
                  <div
                    style={{
                      borderColor: 'var(--rl-warn)',
                      backgroundColor: 'var(--rl-bg)',
                    }}
                    className="space-y-2 rounded-ctl border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                        Tool Stub Overrides Applied
                      </span>
                      <span
                        style={{
                          borderColor: 'var(--rl-warn)',
                          backgroundColor: 'var(--rl-warn-soft)',
                          color: 'var(--rl-warn)',
                        }}
                        className="rounded-chip border px-1.5 py-0.5 font-mono text-xs font-medium"
                      >
                        {comparison.modifiedToolStubs.length} Modified
                      </span>
                    </div>
                    {comparison.modifiedToolStubs.map((mod) => (
                      <div
                        key={mod.toolName}
                        style={{ borderColor: 'var(--rl-border)' }}
                        className="space-y-1 border-t pt-2 font-mono text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <strong style={{ color: 'var(--rl-ink)' }}>{mod.toolName}</strong>
                          <span style={{ color: 'var(--rl-warn)' }}>
                            ({mod.preset || 'custom'})
                          </span>
                        </div>
                        <div
                          style={{
                            backgroundColor: 'var(--rl-err-soft)',
                            color: 'var(--rl-err)',
                          }}
                          className="max-h-20 overflow-auto whitespace-pre-wrap break-words rounded-chip px-2 py-1"
                        >
                          - {mod.originalOutput || '(empty recorded stub)'}
                        </div>
                        <div
                          style={{
                            backgroundColor: 'var(--rl-ok-soft)',
                            color: 'var(--rl-ok)',
                          }}
                          className="max-h-20 overflow-auto whitespace-pre-wrap break-words rounded-chip px-2 py-1"
                        >
                          + {mod.overriddenOutput}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {diffMode === 'split' ? (
                  <div className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
                    <div
                      style={{
                        borderColor: 'var(--rl-err)',
                        backgroundColor: 'var(--rl-bg)',
                      }}
                      className="flex flex-col rounded-ctl border"
                    >
                      <div
                        style={{
                          borderColor: 'var(--rl-border)',
                          backgroundColor: 'var(--rl-err-soft)',
                          color: 'var(--rl-err)',
                        }}
                        className="border-b px-3 py-1.5 font-mono text-xs font-semibold"
                      >
                        Original ({comparison.originalRun.model})
                      </div>
                      <pre
                        style={{ color: 'var(--rl-ink)' }}
                        className="max-h-72 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs"
                      >
                        {comparison.originalOutputText}
                      </pre>
                    </div>
                    <div
                      style={{
                        borderColor: 'var(--rl-ok)',
                        backgroundColor: 'var(--rl-bg)',
                      }}
                      className="flex flex-col rounded-ctl border"
                    >
                      <div
                        style={{
                          borderColor: 'var(--rl-border)',
                          backgroundColor: 'var(--rl-ok-soft)',
                          color: 'var(--rl-ok)',
                        }}
                        className="border-b px-3 py-1.5 font-mono text-xs font-semibold"
                      >
                        Replayed ({comparison.replayedRun.model})
                      </div>
                      <pre
                        style={{ color: 'var(--rl-ink)' }}
                        className="max-h-72 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-xs"
                      >
                        {comparison.replayedOutputText}
                      </pre>
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      borderColor: 'var(--rl-border)',
                      backgroundColor: 'var(--rl-bg)',
                    }}
                    className="max-h-72 flex-1 overflow-auto rounded-ctl border p-2 font-mono text-xs"
                  >
                    {comparison.diffLines.map((line, i) => (
                      <div
                        key={i}
                        style={
                          line.type === 'added'
                            ? {
                                backgroundColor: 'var(--rl-ok-soft)',
                                color: 'var(--rl-ok)',
                              }
                            : line.type === 'removed'
                            ? {
                                backgroundColor: 'var(--rl-err-soft)',
                                color: 'var(--rl-err)',
                              }
                            : { color: 'var(--rl-muted)' }
                        }
                        className="whitespace-pre-wrap break-words px-2 py-0.5"
                      >
                        {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                        {line.text}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span
                    style={{ color: 'var(--rl-muted)' }}
                    className="font-mono text-xs tabular-nums"
                  >
                    Tool stubs injected: {comparison.injectedToolStubs.length}
                    {comparison.modifiedToolStubs && comparison.modifiedToolStubs.length > 0
                      ? ` (${comparison.modifiedToolStubs.length} modified)`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSaveFixAsTest(comparison)}
                    style={{
                      backgroundColor: 'var(--rl-cta)',
                      color: 'var(--rl-cta-ink)',
                    }}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl px-4 py-2 text-xs font-medium"
                  >
                    <Flask size={13} aria-hidden="true" />
                    <span>
                      {comparison.replayedRun.status === 'completed'
                        ? 'Save Fixed Run as CI Test'
                        : 'Save Anyway as CI Test'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
