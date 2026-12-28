import React, { useState } from 'react';
import {
  ArrowCounterClockwise,
  Check,
  ClockCounterClockwise,
  Copy,
  Database,
  Flask,
  Terminal,
} from '@phosphor-icons/react';
import { REPOSITORY_URL } from '../links';

const INSTALL = `git clone ${REPOSITORY_URL}.git
cd replaylab-ai
npm install
npm run build
npm start`;

interface OverviewViewProps {
  proxyBaseUrl: string;
  publicDemo: boolean;
  testCount: number;
  hasDemoRuns: boolean;
  demoLoading: boolean;
  onOpenTraces: () => void;
  onOpenTests: () => void;
  onLoadDemo: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

const SNIPPET = `import OpenAI from 'openai';

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: 'http://127.0.0.1:4100/v1',
  defaultHeaders: {
    'x-replaylab-run-name': 'refund-triage-agent',
  },
});`;

const COMPARISON_ROWS = [
  {
    tool: 'Replaylab AI (replaylab-ai)',
    capture: 'HTTP proxy (baseURL swap)',
    storage: 'Local SQLite + JSON specs',
    replaySafety: 'Step-k replay with recorded tool stubs',
    ciWorkflow: 'Runs your real agent against recorded replies',
    footprint: 'Single Node CLI (no Docker required)',
  },
  {
    tool: 'ReplayOS (Apache-2.0)',
    capture: 'Python SDK wrappers',
    storage: 'SQLite via FastAPI collector',
    replaySafety: 'LCS diff and model/prompt comparisons',
    ciWorkflow: 'Manual test script integration',
    footprint: 'Python collector + Next.js UI',
  },
  {
    tool: 'agentrr (Open Source)',
    capture: 'Python decorator / wrapper',
    storage: 'Local trace JSON files',
    replaySafety: 'Deterministic cache & counterfactual edit',
    ciWorkflow: 'Python pytest / script assertions',
    footprint: 'Python package and CLI',
  },
  {
    tool: 'Langfuse (MIT / EE)',
    capture: 'SDK callbacks & OTel spans',
    storage: 'ClickHouse + PostgreSQL + Redis + S3',
    replaySafety: 'Prompt playground per generation',
    ciWorkflow: 'Dataset experiment runners',
    footprint: 'Multi-container Docker stack or cloud',
  },
  {
    tool: 'promptfoo (MIT)',
    capture: 'Declared eval runs (CLI)',
    storage: 'Local SQLite via Drizzle ORM',
    replaySafety: 'Matrix runs across models/prompts',
    ciWorkflow: 'Declarative YAML eval assertions',
    footprint: 'Node CLI + Express/React UI',
  },
];

export function OverviewView({
  proxyBaseUrl,
  publicDemo,
  testCount,
  hasDemoRuns,
  demoLoading,
  onOpenTraces,
  onOpenTests,
  onLoadDemo,
  onOpenPrivacy,
  onOpenTerms,
}: OverviewViewProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Visitors of the public demo first need the app itself.
  const liveSnippet = publicDemo
    ? INSTALL
    : SNIPPET.replace('http://127.0.0.1:4100/v1', proxyBaseUrl);

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(liveSnippet);
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <main
      style={{ backgroundColor: 'var(--rl-bg)' }}
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden"
    >
      <div className="rl-panel-enter mx-auto w-full max-w-6xl space-y-10 px-4 py-7 sm:px-6 sm:py-10">
        <section className="grid min-w-0 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <h1
              style={{ color: 'var(--rl-ink)' }}
              className="min-w-0 break-words text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
            >
              Turn a failed agent run into a CI test.
            </h1>

            <p
              style={{ color: 'var(--rl-muted)' }}
              className="max-w-2xl text-sm leading-relaxed sm:text-base"
            >
              Change one line, the <code className="font-mono text-[0.95em]">baseURL</code>, and
              Replaylab records every step your AI agent takes on your own computer. Find the step
              that went wrong, try a fix without running real tools, and save it as a test that
              runs your real agent in CI.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenTraces}
                style={{
                  backgroundColor: 'var(--rl-accent)',
                  color: 'var(--rl-accent-ink)',
                }}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[3px] px-4 py-2 text-xs font-medium"
              >
                <ClockCounterClockwise size={15} aria-hidden="true" />
                <span>Open Traces Debugger</span>
              </button>

              {hasDemoRuns ? (
                <button
                  type="button"
                  onClick={onOpenTests}
                  style={{
                    borderColor: 'var(--rl-border-strong)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[3px] border px-4 py-2 text-xs font-medium"
                >
                  <Flask size={15} aria-hidden="true" />
                  <span>Inspect CI Tests ({testCount})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLoadDemo}
                  disabled={demoLoading}
                  style={{
                    borderColor: 'var(--rl-border-strong)',
                    backgroundColor: 'var(--rl-elevated)',
                    color: 'var(--rl-ink)',
                  }}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-[3px] border px-4 py-2 text-xs font-medium disabled:opacity-50"
                >
                  <Database size={15} aria-hidden="true" />
                  <span>{demoLoading ? 'Seeding Samples...' : 'Load Sample Failures'}</span>
                </button>
              )}
            </div>

            <div
              style={{
                borderColor: 'var(--rl-border)',
                backgroundColor: 'var(--rl-surface)',
              }}
              className="min-w-0 max-w-full overflow-hidden rounded-[3px] border"
            >
              <div
                style={{ borderColor: 'var(--rl-border)' }}
                className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2"
              >
                <span
                  style={{ color: 'var(--rl-muted)' }}
                  className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium"
                >
                  <Terminal
                    size={13}
                    style={{ color: 'var(--rl-accent)' }}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">{publicDemo
                      ? 'Run it on your computer (Node.js 22.5 or newer)'
                      : 'Point your OpenAI client at the local proxy'}</span>
                </span>
                <button
                  type="button"
                  onClick={handleCopySnippet}
                  style={{ color: 'var(--rl-muted)' }}
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-[2px] px-2.5 font-mono text-xs hover:underline"
                >
                  {copiedSnippet ? (
                    <Check size={12} style={{ color: 'var(--rl-ok)' }} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                  <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre
                style={{ color: 'var(--rl-ink)', backgroundColor: 'var(--rl-elevated)' }}
                className="w-full max-w-full overflow-x-auto p-3.5 font-mono text-xs leading-relaxed"
              >
                {liveSnippet}
              </pre>
            </div>
          </div>

          <div
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-surface)',
            }}
            className="min-w-0 rounded-[3px] border lg:col-span-5"
          >
            <div
              style={{ borderColor: 'var(--rl-border)' }}
              className="flex items-center justify-between border-b px-4 py-2.5"
            >
              <span style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                Debugging Lifecycle
              </span>
              <ArrowCounterClockwise
                size={14}
                style={{ color: 'var(--rl-accent)' }}
                aria-hidden="true"
              />
            </div>
            <ol className="divide-y divide-[var(--rl-border)]">
              <li className="px-4 py-3">
                <div className="flex items-baseline gap-2.5">
                  <span
                    style={{ color: 'var(--rl-accent)' }}
                    className="font-mono text-xs font-semibold tabular-nums"
                  >
                    01
                  </span>
                  <div className="min-w-0">
                    <div style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                      Record Multi-Step Runs Locally
                    </div>
                    <p
                      style={{ color: 'var(--rl-muted)' }}
                      className="mt-1 text-xs leading-relaxed"
                    >
                      Every <code className="font-mono text-xs">/v1/chat/completions</code>{' '}
                      turn, SSE stream, latency metric, and tool stub writes to SQLite with secrets
                      redacted beforehand.
                    </p>
                  </div>
                </div>
              </li>
              <li className="px-4 py-3">
                <div className="flex items-baseline gap-2.5">
                  <span
                    style={{ color: 'var(--rl-accent)' }}
                    className="font-mono text-xs font-semibold tabular-nums"
                  >
                    02
                  </span>
                  <div className="min-w-0">
                    <div style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                      Inspect Every Prompt &amp; Tool Stub
                    </div>
                    <p
                      style={{ color: 'var(--rl-muted)' }}
                      className="mt-1 text-xs leading-relaxed"
                    >
                      Walk step-by-step through system messages, model tool calls, redacted headers,
                      and token breakdowns with keyboard navigation (
                      <code className="font-mono text-xs">j</code> /{' '}
                      <code className="font-mono text-xs">k</code>).
                    </p>
                  </div>
                </div>
              </li>
              <li className="px-4 py-3">
                <div className="flex items-baseline gap-2.5">
                  <span
                    style={{ color: 'var(--rl-accent)' }}
                    className="font-mono text-xs font-semibold tabular-nums"
                  >
                    03
                  </span>
                  <div className="min-w-0">
                    <div style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                      Fork Step k Without Live Side Effects
                    </div>
                    <p
                      style={{ color: 'var(--rl-muted)' }}
                      className="mt-1 text-xs leading-relaxed"
                    >
                      Edit the prompt or switch models at any step. Recorded tool outputs are
                      injected automatically so real side-effect functions never run again.
                    </p>
                  </div>
                </div>
              </li>
              <li className="px-4 py-3">
                <div className="flex items-baseline gap-2.5">
                  <span
                    style={{ color: 'var(--rl-accent)' }}
                    className="font-mono text-xs font-semibold tabular-nums"
                  >
                    04
                  </span>
                  <div className="min-w-0">
                    <div style={{ color: 'var(--rl-ink)' }} className="text-xs font-semibold">
                      Lock the Fix as a CI Regression Test
                    </div>
                    <p
                      style={{ color: 'var(--rl-muted)' }}
                      className="mt-1 text-xs leading-relaxed"
                    >
                      Save assertions (<code className="font-mono text-xs">json_valid</code>,{' '}
                      <code className="font-mono text-xs">contains_text</code>,{' '}
                      <code className="font-mono text-xs">max_tokens</code>) to{' '}
                      <code className="font-mono text-xs">.replaylab/tests/</code>. In CI,{' '}
                      <code className="font-mono text-xs">test --agent</code> starts your real
                      agent, plays back the recorded model replies, and fails if it behaves
                      differently.
                    </p>
                  </div>
                </div>
              </li>
            </ol>
          </div>
        </section>

        <section className="min-w-0 space-y-3">
          <div>
            <h2 style={{ color: 'var(--rl-ink)' }} className="text-base font-semibold">
              How Replaylab Compares
            </h2>
            <p style={{ color: 'var(--rl-muted)' }} className="mt-1 text-xs">
              Based on each project's public documentation when this page was written. Projects
              change, so check their own sites before you decide.
            </p>
          </div>

          <div
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-elevated)',
            }}
            tabIndex={0}
            role="region"
            aria-label="Comparison table"
            className="w-full max-w-full overflow-x-auto rounded-[3px] border"
          >
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr
                  style={{
                    borderColor: 'var(--rl-border)',
                    backgroundColor: 'var(--rl-surface)',
                    color: 'var(--rl-muted)',
                  }}
                  className="border-b text-xs"
                >
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Tool</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Capture Model</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Persistence</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Replay Isolation</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">CI / Evals</th>
                  <th scope="col" className="px-3.5 py-2.5 font-semibold">Runtime Footprint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rl-border)]">
                {COMPARISON_ROWS.map((row, idx) => (
                  <tr
                    key={row.tool}
                    style={
                      idx === 0
                        ? { backgroundColor: 'var(--rl-accent-soft)' }
                        : { backgroundColor: 'transparent' }
                    }
                  >
                    <td
                      style={{ color: idx === 0 ? 'var(--rl-accent)' : 'var(--rl-ink)' }}
                      className="whitespace-nowrap px-3.5 py-2.5 font-mono text-xs font-semibold"
                    >
                      {row.tool}
                    </td>
                    <td style={{ color: 'var(--rl-ink)' }} className="px-3.5 py-2.5">
                      {row.capture}
                    </td>
                    <td style={{ color: 'var(--rl-ink)' }} className="px-3.5 py-2.5">
                      {row.storage}
                    </td>
                    <td style={{ color: 'var(--rl-ink)' }} className="px-3.5 py-2.5">
                      {row.replaySafety}
                    </td>
                    <td style={{ color: 'var(--rl-ink)' }} className="px-3.5 py-2.5">
                      {row.ciWorkflow}
                    </td>
                    <td style={{ color: 'var(--rl-muted)' }} className="px-3.5 py-2.5">
                      {row.footprint}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <footer
          style={{ borderColor: 'var(--rl-border)', color: 'var(--rl-muted)' }}
          className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs"
        >
          <div>
            Replaylab AI (<code className="font-mono text-xs">replaylab-ai</code>) binds locally
            to <code className="font-mono text-xs">127.0.0.1</code> by default and includes
            labelled offline sample runs for evaluation.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="inline-flex min-h-[44px] min-w-[44px] items-center px-2 underline hover:text-[var(--rl-ink)]"
            >
              Privacy Policy (Draft)
            </button>
            <button
              type="button"
              onClick={onOpenTerms}
              className="inline-flex min-h-[44px] min-w-[44px] items-center px-2 underline hover:text-[var(--rl-ink)]"
            >
              Terms of Use (Draft)
            </button>
          </div>
        </footer>
      </div>
    </main>
  );
}
