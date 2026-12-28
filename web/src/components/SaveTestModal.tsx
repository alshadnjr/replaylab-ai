import React, { useState } from 'react';
import { Flask, Plus, Trash, X } from '@phosphor-icons/react';
import type { AssertionRule, AssertionType, ChatMessage, RunDetail } from '@replaylab-ai/shared';
import { normalizeBoundedNumber, normalizeModelName } from '@replaylab-ai/shared';
import { replaylabApi } from '../api';
import { Modal } from './Modal';

interface SaveTestModalProps {
  detail: RunDetail;
  stepIndex: number;
  overrideRunId?: string;
  overrideRunName?: string;
  overrideMessages?: ChatMessage[];
  overrideModel?: string;
  overrideOutput?: string;
  publicDemo: boolean;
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
  overrideRunId,
  overrideRunName,
  overrideMessages,
  overrideModel,
  overrideOutput,
  publicDemo,
  onClose,
  onSaved,
}: SaveTestModalProps) {
  const targetRunId = overrideRunId || detail.run.id;
  const targetRunName = overrideRunName || detail.run.name;
  const anchorStep =
    detail.steps[stepIndex]?.kind === 'tool_stub'
      ? detail.steps.slice(stepIndex + 1).find((s) => s.kind !== 'tool_stub') ||
      [...detail.steps.slice(0, stepIndex)].reverse().find((s) => s.kind !== 'tool_stub') ||
      detail.steps[stepIndex]
      : detail.steps[stepIndex];

  const [name, setName] = useState(`${targetRunName.replace(/\s*\[Replay.*\]/, '')} Regression`);
  const [description, setDescription] = useState(
    `CI regression check generated from ${targetRunId} (step ${stepIndex + 1})`
  );
  const [exportToDisk, setExportToDisk] = useState(!publicDemo);
  const isFailedOriginal = !overrideRunId && detail.run.status === 'failed';
  // Only suggest a JSON check for agents that answer in JSON.
  const looksLikeJson = /[{[]/.test(overrideOutput ?? anchorStep?.assistantText ?? '');
  const [assertions, setAssertions] = useState<AssertionRule[]>([
    { id: 'rule_1', type: 'status_ok' },
    ...(looksLikeJson ? [{ id: 'rule_2', type: 'json_valid' as const }] : []),
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    const blank = assertions.find(
      (r) =>
        ['contains_text', 'not_contains_text', 'tool_called'].includes(r.type) &&
        !String(r.value ?? '').trim()
    );
    if (blank) {
      setError('One check has no value. Fill it in or remove it.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const messages =
        overrideMessages ||
        anchorStep?.requestBody?.messages || [{ role: 'user', content: detail.run.name }];
      const cleanedAssertions = assertions.map((rule) => {
        if (rule.type === 'max_latency_ms' || rule.type === 'max_tokens') {
          return {
            ...rule,
            value: normalizeBoundedNumber(rule.value, { min: 1, integer: true }) ?? 2000,
          };
        }
        return typeof rule.value === 'string' ? { ...rule, value: rule.value.trim() } : rule;
      });
      const res = await replaylabApi.saveAsTest({
        runId: targetRunId,
        stepIndex,
        name: name.trim(),
        description: description.trim(),
        model: normalizeModelName(overrideModel || anchorStep?.model, detail.run.model),
        messages,
        assertions: cleanedAssertions,
        exportToDisk,
      });
      onSaved(res.spec.slug, res.exportedPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save CI regression test');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal labelledBy="save-test-title" onClose={onClose}>
      <form
        onSubmit={handleSave}
        style={{
          borderColor: 'var(--rl-border-strong)',
          backgroundColor: 'var(--rl-elevated)',
          color: 'var(--rl-ink)',
        }}
        className="rl-panel-enter flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[4px] border"
      >
        <div
          style={{ borderColor: 'var(--rl-border)' }}
          className="flex items-center justify-between border-b px-5 py-3"
        >
          <div className="flex items-center gap-2">
            <Flask size={15} style={{ color: 'var(--rl-accent)' }} aria-hidden="true" />
            <h2 id="save-test-title" style={{ color: 'var(--rl-ink)' }} className="text-sm font-semibold">
              Turn Run into CI Regression Test
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save test dialog"
            style={{ color: 'var(--rl-muted)' }}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {isFailedOriginal && (
            <p className="rounded-[3px] border border-[var(--rl-warn)] bg-[var(--rl-warn-soft)] px-3 py-2 text-xs">
              This run failed, so its test may fail too. To save the fixed behaviour, use Replay
              first and save the result.
            </p>
          )}
          <label htmlFor="save-test-name" className="block">
            <span style={{ color: 'var(--rl-muted)' }} className="mb-1 block text-xs font-medium">
              Test Name
            </span>
            <input
              id="save-test-name"
              name="testName"
              required
              data-autofocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-bg)',
                color: 'var(--rl-ink)',
              }}
              className="min-h-[44px] w-full rounded-[3px] border px-3 py-2 text-xs"
            />
          </label>

          <label htmlFor="save-test-description" className="block">
            <span style={{ color: 'var(--rl-muted)' }} className="mb-1 block text-xs font-medium">
              Description
            </span>
            <input
              id="save-test-description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-bg)',
                color: 'var(--rl-ink)',
              }}
              className="min-h-[44px] w-full rounded-[3px] border px-3 py-2 text-xs"
            />
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span style={{ color: 'var(--rl-muted)' }} className="text-xs font-medium">
                Assertions ({assertions.length})
              </span>
              <button
                type="button"
                onClick={addRule}
                style={{
                  borderColor: 'var(--rl-border-strong)',
                  backgroundColor: 'var(--rl-surface)',
                  color: 'var(--rl-ink)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-[3px] border px-3 text-xs font-medium"
              >
                <Plus size={12} aria-hidden="true" />
                <span>Add Assertion</span>
              </button>
            </div>

            <div className="space-y-2">
              {assertions.map((rule) => {
                const meta = ASSERTION_OPTIONS.find((o) => o.type === rule.type);
                return (
                  <div
                    key={rule.id}
                    style={{
                      borderColor: 'var(--rl-border)',
                      backgroundColor: 'var(--rl-surface)',
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-[3px] border p-2"
                  >
                    <select
                      id={`assertion-type-${rule.id}`}
                      name={`assertionType-${rule.id}`}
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
                      style={{
                        borderColor: 'var(--rl-border)',
                        backgroundColor: 'var(--rl-elevated)',
                        color: 'var(--rl-ink)',
                      }}
                      className="min-h-[44px] rounded-[2px] border px-2.5 py-1.5 font-mono text-xs"
                    >
                      {ASSERTION_OPTIONS.map((opt) => (
                        <option key={opt.type} value={opt.type}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    {meta?.needsValue && (
                      <input
                        id={`assertion-val-${rule.id}`}
                        name={`assertionValue-${rule.id}`}
                        value={rule.value ?? ''}
                        onChange={(e) =>
                          updateRule(rule.id, {
                            value:
                              rule.type === 'max_latency_ms' || rule.type === 'max_tokens'
                                ? Number(e.target.value)
                                : e.target.value,
                          })
                        }
                        placeholder="Expected value"
                        aria-label="Expected assertion value"
                        style={{
                          borderColor: 'var(--rl-border)',
                          backgroundColor: 'var(--rl-elevated)',
                          color: 'var(--rl-ink)',
                        }}
                        className="min-h-[44px] min-w-0 flex-1 rounded-[2px] border px-2.5 py-1.5 font-mono text-xs"
                      />
                    )}

                    {assertions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRule(rule.id)}
                        aria-label="Remove assertion"
                        style={{ color: 'var(--rl-muted)' }}
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px]"
                      >
                        <Trash size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <label
            hidden={publicDemo}
            htmlFor="save-test-export"
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-surface)',
              color: 'var(--rl-ink)',
            }}
            className="min-h-[44px] cursor-pointer items-start gap-2.5 rounded-[3px] border p-3 text-xs [&:not([hidden])]:flex"
          >
            <input
              id="save-test-export"
              name="exportToDisk"
              type="checkbox"
              checked={exportToDisk}
              onChange={(e) => setExportToDisk(e.target.checked)}
              style={{ accentColor: 'var(--rl-accent)' }}
              className="mt-0.5 h-5 w-5 shrink-0"
            />
            <span>
              Export redacted test spec to{' '}
              <code style={{ color: 'var(--rl-accent)' }} className="font-mono text-xs">
                .replaylab/tests/*.replaylab-test.json
              </code>{' '}
              so you can commit it and run it in CI.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              style={{
                borderColor: 'var(--rl-err)',
                backgroundColor: 'var(--rl-err-soft)',
                color: 'var(--rl-err)',
              }}
              className="rounded-[2px] border px-3 py-2 font-mono text-xs"
            >
              {error}
            </div>
          )}
        </div>

        <div
          style={{ borderColor: 'var(--rl-border)' }}
          className="flex items-center justify-end gap-2 border-t px-5 py-3"
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              borderColor: 'var(--rl-border-strong)',
              backgroundColor: 'var(--rl-surface)',
              color: 'var(--rl-ink)',
            }}
            className="min-h-[44px] min-w-[44px] rounded-[3px] border px-4 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{
              backgroundColor: 'var(--rl-accent)',
              color: 'var(--rl-accent-ink)',
            }}
            className="min-h-[44px] min-w-[44px] whitespace-nowrap rounded-[3px] px-4 py-2 text-xs font-medium disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save CI Regression Test'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
