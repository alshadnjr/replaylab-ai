import React, { useState } from 'react';
import { Check, Code2, Copy, MessageSquare, ShieldCheck, Wrench } from 'lucide-react';
import type { AgentStep } from '@rewind/shared';

interface StepInspectorProps {
  step: AgentStep | undefined;
}

export function StepInspector({ step }: StepInspectorProps) {
  const [viewMode, setViewMode] = useState<'formatted' | 'raw'>('formatted');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!step) {
    return (
      <div className="p-6 text-center text-xs text-slate-500">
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
      // Ignore clipboard failures
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white p-5 dark:bg-[#0B0D11]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Step {step.stepIndex + 1} Details
          </span>
          <span>·</span>
          <span>{step.model}</span>
          <span>·</span>
          <span>
            {step.promptTokens} in / {step.completionTokens} out
          </span>
          {step.streamed && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">
              SSE Streamed
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-[#12161F]">
          <button
            type="button"
            onClick={() => setViewMode('formatted')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
              viewMode === 'formatted'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            <MessageSquare size={12} />
            <span>Trace View</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('raw')}
            className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
              viewMode === 'raw'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#1C2230] dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            <Code2 size={12} />
            <span>Raw JSON &amp; Redacted Headers</span>
          </button>
        </div>
      </div>

      {viewMode === 'formatted' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Request / Prompt Input */}
          <section className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-[#11151E]">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {step.kind === 'tool_stub' ? 'Recorded Tool Result Input' : 'Input Messages'}
              </h3>
              <button
                type="button"
                onClick={() =>
                  copyText('req', JSON.stringify(step.requestBody?.messages || [], null, 2))
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                {copiedId === 'req' ? <Check size={12} /> : <Copy size={12} />}
                <span>Copy</span>
              </button>
            </div>

            {step.kind === 'tool_stub' ? (
              <div className="rounded border border-teal-200 bg-white p-3 dark:border-teal-900/60 dark:bg-[#0B0D11]">
                <div className="mb-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                  <Wrench size={13} />
                  <span>{step.toolResultName || 'tool'}</span>
                </div>
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap font-mono text-xs text-slate-800 dark:text-slate-200">
                  {step.toolResultContent || ''}
                </pre>
              </div>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {(step.requestBody?.messages || []).map((msg, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0B0D11]"
                  >
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <span>
                        {msg.role}
                        {msg.name ? ` (${msg.name})` : ''}
                      </span>
                      <span>#{idx + 1}</span>
                    </div>
                    {msg.content && (
                      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                        {msg.content}
                      </pre>
                    )}
                    {msg.tool_calls && msg.tool_calls.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        {msg.tool_calls.map((tc) => (
                          <div
                            key={tc.id}
                            className="rounded bg-slate-100 p-2 font-mono text-[11px] dark:bg-slate-900"
                          >
                            <span className="font-semibold text-teal-700 dark:text-teal-400">
                              {tc.function.name}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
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

          {/* Response / Output */}
          <section className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-[#11151E]">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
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
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                {copiedId === 'res' ? <Check size={12} /> : <Copy size={12} />}
                <span>Copy</span>
              </button>
            </div>

            {step.errorMessage && (
              <div className="mb-3 rounded border border-rose-200 bg-rose-50 p-3 font-mono text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
                {step.errorMessage}
              </div>
            )}

            {step.toolCalls.length > 0 && (
              <div className="mb-3 space-y-2">
                {step.toolCalls.map((tc) => (
                  <div
                    key={tc.id}
                    className="rounded border border-amber-200 bg-amber-50/70 p-2.5 dark:border-amber-900/60 dark:bg-amber-950/30"
                  >
                    <div className="font-mono text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Tool Call: {tc.function.name}
                    </div>
                    <pre className="mt-1 whitespace-pre-wrap break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                      {tc.function.arguments}
                    </pre>
                  </div>
                ))}
              </div>
            )}

            {step.assistantText ? (
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0D11] dark:text-slate-200">
                {step.assistantText}
              </pre>
            ) : (
              !step.errorMessage &&
              step.toolCalls.length === 0 && (
                <div className="rounded border border-slate-200 bg-white p-3 font-mono text-xs text-slate-500 dark:border-slate-800 dark:bg-[#0B0D11]">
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
          <div className="flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 font-mono text-xs text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              Sensitive headers &amp; API tokens are automatically redacted before saving to SQLite.
            </span>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#11151E]">
              <div className="mb-2 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                Redacted Request Headers &amp; Body
              </div>
              <pre className="max-h-96 overflow-auto font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {JSON.stringify(
                  { headers: step.requestHeaders, body: step.requestBody },
                  null,
                  2
                )}
              </pre>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#11151E]">
              <div className="mb-2 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                Recorded Response Payload
              </div>
              <pre className="max-h-96 overflow-auto font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {JSON.stringify(step.responseBody, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
