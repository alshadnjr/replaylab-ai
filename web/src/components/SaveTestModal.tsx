import React, { useEffect, useState } from 'react';
import { FlaskConical, Plus, Trash2, X } from 'lucide-react';
import type { AssertionRule, AssertionType, ChatMessage, RunDetail } from '@rewind/shared';
import { rewindApi } from '../api';

interface SaveTestModalProps {
  detail: RunDetail;
  stepIndex: number;
  overrideMessages?: ChatMessage[];
  overrideModel?: string;
  onClose: () => void;
  onSaved: (slug: string, exportedPath: string | null) => void;
}

const ASSERTION_OPTIONS: Array<{ type: AssertionType; label: string; needsValue: boolean }> = [
  { type: 'status_ok', label: 'HTTP 2xx & No Error', needsValue: false },
  { type: 'json_valid', label: 'Valid JSON Output', needsValue: false },
  { type: 'contains_text', label: 'Output Contains Text', needsValue: true },
  { type: 'not_contains_text', label: 'Output Omits Text', needsValue: true },
  { type: 'tool_called', label: 'Called Tool Name', needsValue: true },
  { type: 'max_latency_ms', label: 'Max Latency (ms)', needsValue: true },
  { type: 'max_tokens', label: 'Max Total Tokens', needsValue: true },
];

export function SaveTestModal({
  detail,
  stepIndex,
  overrideMessages,
  overrideModel,
  onClose,
  onSaved,
}: SaveTestModalProps) {
  const anchorStep =
    detail.steps[stepIndex]?.kind === 'tool_stub'
      ? detail.steps.slice(stepIndex + 1).find((s) => s.kind !== 'tool_stub') ||
        [...detail.steps.slice(0, stepIndex)].reverse().find((s) => s.kind !== 'tool_stub') ||
        detail.steps[stepIndex]
      : detail.steps[stepIndex];

  const [name, setName] = useState(`${detail.run.name.replace(/\s*\[Replay.*\]/, '')} Regression`);
  const [description, setDescription] = useState(
    `Regression check generated from ${detail.run.id} (step ${stepIndex + 1})`
  );
  const [exportToDisk, setExportToDisk] = useState(true);
  const [assertions, setAssertions] = useState<AssertionRule[]>([
    { id: 'rule_1', type: 'status_ok' },
    { id: 'rule_2', type: 'json_valid' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const addRule = () => {
    setAssertions((prev) => [
      ...prev,
      {
        id: `rule_${Date.now()}`,
        type: 'contains_text',
        value: '',
      },
    ]);
  };

  const updateRule = (id: string, patch: Partial<AssertionRule>) => {
    setAssertions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRule = (id: string) => {
    setAssertions((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const messages =
        overrideMessages ||
        anchorStep?.requestBody?.messages || [
          { role: 'user', content: detail.run.name },
        ];
      const res = await rewindApi.saveAsTest({
        runId: detail.run.id,
        stepIndex,
        name,
        description,
        model: overrideModel || anchorStep?.model || detail.run.model,
        messages,
        assertions,
        exportToDisk,
      });
      onSaved(res.spec.slug, res.exportedPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save regression test');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-test-title"
    >
      <form
        onSubmit={handleSave}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#10131A]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FlaskConical size={16} className="text-teal-600 dark:text-teal-400" />
            <h2
              id="save-test-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Save Trace as Regression Test
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save test dialog"
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          <label className="block">
            <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Test Name
            </span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              Description
            </span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0D11] dark:text-slate-100"
            />
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Assertions ({assertions.length})
              </span>
              <button
                type="button"
                onClick={addRule}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus size={12} />
                <span>Add Assertion</span>
              </button>
            </div>

            <div className="space-y-2">
              {assertions.map((rule) => {
                const meta = ASSERTION_OPTIONS.find((o) => o.type === rule.type);
                return (
                  <div
                    key={rule.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-[#0B0D11]"
                  >
                    <select
                      value={rule.type}
                      onChange={(e) =>
                        updateRule(rule.id, {
                          type: e.target.value as AssertionType,
                          value:
                            e.target.value === 'max_latency_ms'
                              ? 5000
                              : e.target.value === 'max_tokens'
                              ? 2000
                              : '',
                        })
                      }
                      aria-label="Assertion rule type"
                      className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-[#131720] dark:text-slate-100"
                    >
                      {ASSERTION_OPTIONS.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {meta?.needsValue && (
                      <input
                        value={rule.value ?? ''}
                        onChange={(e) =>
                          updateRule(rule.id, {
                            value:
                              rule.type === 'max_latency_ms' || rule.type === 'max_tokens'
                                ? Number(e.target.value)
                                : e.target.value,
                          })
                        }
                        placeholder="Expected value..."
                        aria-label="Expected assertion value"
                        className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-[#131720] dark:text-slate-100"
                      />
                    )}

                    {assertions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRule(rule.id)}
                        aria-label="Remove assertion"
                        className="rounded p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0B0D11] dark:text-slate-300">
            <input
              type="checkbox"
              checked={exportToDisk}
              onChange={(e) => setExportToDisk(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            <span>
              Export redacted test file to{' '}
              <code className="font-mono text-[11px] text-teal-600 dark:text-teal-400">
                .rewind/tests/*.rewind-test.json
              </code>{' '}
              so CLI (`npx rewind test`) and GitHub Actions CI run it automatically.
            </span>
          </label>

          {error && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 font-mono text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-teal-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Regression Test'}
          </button>
        </div>
      </form>
    </div>
  );
}
