import React, { useState } from 'react';
import { ChatText, Check, Code, Copy, ShieldCheck, Wrench } from '@phosphor-icons/react';
import type { AgentStep } from '@replaylab-ai/shared';

interface StepInspectorProps {
  step: AgentStep | undefined;
  loading?: boolean;
}

export function StepInspector({ step, loading = false }: StepInspectorProps) {
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (loading && !step) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading step inspection"
        className="flex-1 overflow-y-auto p-5"
        style={{ backgroundColor: 'var(--rl-bg)' }}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-4 w-56 rounded-[2px]" />
          <div style={{ backgroundColor: 'var(--rl-hover)' }} className="h-7 w-48 rounded-[2px]" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {[0, 1].map((col) => (
            <div
              key={col}
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
              }}
              className="space-y-3 rounded-[3px] border p-4"
            >
              <div
                style={{ backgroundColor: 'var(--rl-hover)' }}
                className="h-3.5 w-36 rounded-[2px]"
              />
              <div
                style={{ backgroundColor: 'var(--rl-hover)' }}
                className="h-24 w-full rounded-[2px]"
              />
              <div
                style={{ backgroundColor: 'var(--rl-hover)' }}
                className="h-16 w-full rounded-[2px]"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!step) {
    return (
      <div
        style={{ color: 'var(--rl-muted)', backgroundColor: 'var(--rl-bg)' }}
        className="p-6 text-center text-xs"
      >
        Select a step above to inspect its messages, tool calls, and response.
      </div>
    );
  }

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <div
      style={{ backgroundColor: 'var(--rl-bg)' }}
      className="flex-1 overflow-y-auto p-4 sm:p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div
          style={{ color: 'var(--rl-muted)' }}
          className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums"
        >
          <span style={{ color: 'var(--rl-ink)' }} className="font-semibold">
            Step {step.stepIndex + 1} Details
          </span>
          <span aria-hidden="true">/</span>
          <span>{step.model}</span>
          <span aria-hidden="true">/</span>
          <span>
            {step.promptTokens} in, {step.completionTokens} out
          </span>
          {step.streamed && (
            <span
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
                color: 'var(--rl-muted)',
              }}
              className="rounded-[2px] border px-1.5 py-0.5 text-[10px]"
            >
              SSE Streamed
            </span>
          )}
        </div>

        <div
          style={{
            borderColor: 'var(--rl-border)',
            backgroundColor: 'var(--rl-surface)',
          }}
          className="flex items-center gap-1 rounded-[3px] border p-0.5"
          role="tablist"
          aria-label="Step inspection view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'formatted'}
            onClick={() => setViewMode('formatted')}
            style={
              viewMode === 'formatted'
                ? {
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                    borderColor: 'var(--rl-border)',
                  }
                : { color: 'var(--rl-muted)', borderColor: 'transparent' }
            }
            className="inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium"
          >
            <ChatText size={13} aria-hidden="true" />
            <span>Trace View</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'raw'}
            onClick={() => setViewMode('raw')}
            style={
              viewMode === 'raw'
                ? {
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                    borderColor: 'var(--rl-border)',
                  }
                : { color: 'var(--rl-muted)', borderColor: 'transparent' }
            }
            className="inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 text-xs font-medium"
          >
            <Code size={13} aria-hidden="true" />
            <span>Raw JSON &amp; Redacted Headers</span>
          </button>
        </div>
      </div>

      {viewMode === 'formatted' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-surface)',
            }}
            className="rounded-[3px] border p-3.5"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3
                style={{ color: 'var(--rl-muted)' }}
                className="font-mono text-[11px] font-semibold uppercase tracking-wider"
              >
                {step.kind === 'tool_stub' ? 'Recorded Tool Result Input' : 'Input Messages'}
              </h3>
              <button
                type="button"
                onClick={() =>
                  copyText('req', JSON.stringify(step.requestBody?.messages || [], null, 2))
                }
                style={{ color: 'var(--rl-muted)' }}
                className="inline-flex items-center gap-1 text-[11px] hover:underline"
              >
                {copiedId === 'req' ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Copy size={12} aria-hidden="true" />
                )}
                <span>{copiedId === 'req' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {step.kind === 'tool_stub' ? (
              <div
                style={{
                  borderColor: 'var(--rl-accent)',
                  backgroundColor: 'var(--rl-elevated)',
                }}
                className="rounded-[3px] border p-3"
              >
                <div
                  style={{ color: 'var(--rl-accent)' }}
                  className="mb-1.5 flex items-center gap-1.5 font-mono text-xs font-semibold"
                >
                  <Wrench size={13} aria-hidden="true" />
                  <span>{step.toolResultName || 'tool'}</span>
                </div>
                <pre
                  style={{ color: 'var(--rl-ink)' }}
                  className="max-h-80 overflow-auto whitespace-pre-wrap break-words font-mono text-xs"
                >
                  {step.toolResultContent || ''}
                </pre>
              </div>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {(step.requestBody?.messages || []).map((msg, idx) => (
                  <div
                    key={idx}
                    style={{
                      borderColor: 'var(--rl-border)',
                      backgroundColor: 'var(--rl-elevated)',
                    }}
                    className="rounded-[2px] border p-2.5"
                  >
                    <div
                      style={{ color: 'var(--rl-muted)' }}
                      className="mb-1 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider"
                    >
                      <span>
                        {msg.role}
                        {msg.name ? ` (${msg.name})` : ''}
                      </span>
                      <span className="tabular-nums">#{idx + 1}</span>
                    </div>
                    {msg.content && (
                      <pre
                        style={{ color: 'var(--rl-ink)' }}
                        className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed"
                      >
                        {msg.content}
                      </pre>
                    )}
                    {msg.tool_calls && msg.tool_calls.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {msg.tool_calls.map((tc) => (
                          <div
                            key={tc.id}
                            style={{
                              borderColor: 'var(--rl-border)',
                              backgroundColor: 'var(--rl-surface)',
                            }}
                            className="rounded-[2px] border p-2 font-mono text-[11px]"
                          >
                            <span style={{ color: 'var(--rl-accent)' }} className="font-semibold">
                              {tc.function.name}
                            </span>
                            <span style={{ color: 'var(--rl-muted)' }}>
                              ({tc.function.arguments})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-surface)',
            }}
            className="rounded-[3px] border p-3.5"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3
                style={{ color: 'var(--rl-muted)' }}
                className="font-mono text-[11px] font-semibold uppercase tracking-wider"
              >
                Output &amp; Tool Calls
              </h3>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'res',
                    step.assistantText ||
                      JSON.stringify(step.toolCalls, null, 2) ||
                      step.errorMessage ||
                      ''
                  )
                }
                style={{ color: 'var(--rl-muted)' }}
                className="inline-flex items-center gap-1 text-[11px] hover:underline"
              >
                {copiedId === 'res' ? (
                  <Check size={12} aria-hidden="true" />
                ) : (
                  <Copy size={12} aria-hidden="true" />
                )}
                <span>{copiedId === 'res' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            {step.errorMessage && (
              <div
                style={{
                  borderColor: 'var(--rl-err)',
                  backgroundColor: 'var(--rl-err-soft)',
                  color: 'var(--rl-err)',
                }}
                className="mb-3 rounded-[2px] border p-3 font-mono text-xs"
              >
                {step.errorMessage}
              </div>
            )}

            {step.toolCalls.length > 0 && (
              <div className="mb-3 space-y-2">
                {step.toolCalls.map((tc) => (
                  <div
                    key={tc.id}
                    style={{
                      borderColor: 'var(--rl-warn)',
                      backgroundColor: 'var(--rl-warn-soft)',
                    }}
                    className="rounded-[2px] border p-2.5"
                  >
                    <div
                      style={{ color: 'var(--rl-warn)' }}
                      className="font-mono text-xs font-semibold"
                    >
                      Tool Call: {tc.function.name}
                    </div>
                    <pre
                      style={{ color: 'var(--rl-ink)' }}
                      className="mt-1 whitespace-pre-wrap break-all font-mono text-[11px]"
                    >
                      {tc.function.arguments}
                    </pre>
                  </div>
                ))}
              </div>
            )}

            {step.assistantText ? (
              <pre
                style={{
                  borderColor: 'var(--rl-border)',
                  backgroundColor: 'var(--rl-elevated)',
                  color: 'var(--rl-ink)',
                }}
                className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-[2px] border p-3 font-mono text-xs leading-relaxed"
              >
                {step.assistantText}
              </pre>
            ) : (
              !step.errorMessage &&
              step.toolCalls.length === 0 && (
                <div
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-muted)',
                  }}
                  className="rounded-[2px] border p-3 font-mono text-xs"
                >
                  {step.kind === 'tool_stub'
                    ? 'Tool result injected before subsequent LLM request.'
                    : 'No assistant text emitted in this step.'}
                </div>
              )
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            style={{
              borderColor: 'var(--rl-ok)',
              backgroundColor: 'var(--rl-ok-soft)',
              color: 'var(--rl-ok)',
            }}
            className="flex items-center gap-2 rounded-[2px] border px-3 py-2 font-mono text-xs"
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              Sensitive headers and API tokens are automatically redacted before saving to SQLite.
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
              }}
              className="rounded-[3px] border p-3"
            >
              <div
                style={{ color: 'var(--rl-muted)' }}
                className="mb-2 font-mono text-xs font-semibold"
              >
                Redacted Request Headers &amp; Body
              </div>
              <pre
                style={{ color: 'var(--rl-ink)' }}
                className="max-h-96 overflow-auto font-mono text-[11px]"
              >
                {JSON.stringify(
                  { headers: step.requestHeaders, body: step.requestBody },
                  null,
                  2
                )}
              </pre>
            </div>
            <div
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
              }}
              className="rounded-[3px] border p-3"
            >
              <div
                style={{ color: 'var(--rl-muted)' }}
                className="mb-2 font-mono text-xs font-semibold"
              >
                Recorded Response Payload
              </div>
              <pre
                style={{ color: 'var(--rl-ink)' }}
                className="max-h-96 overflow-auto font-mono text-[11px]"
              >
                {JSON.stringify(step.responseBody, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
