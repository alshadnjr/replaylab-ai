import React from 'react';
import { LockSimple, Scales } from '@phosphor-icons/react';

interface LegalViewProps {
  mode: 'privacy' | 'terms';
  onModeChange: (mode: 'privacy' | 'terms') => void;
  onBackToTraces: () => void;
}

export function LegalView({ mode, onModeChange, onBackToTraces }: LegalViewProps) {
  return (
    <main style={{ backgroundColor: 'var(--rl-bg)' }} className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="rl-panel-enter mx-auto max-w-4xl space-y-5">
        <div
          style={{
            borderColor: 'var(--rl-border)',
            backgroundColor: 'var(--rl-surface)',
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border p-4"
        >
          <div className="flex items-center gap-2">
            {mode === 'privacy' ? (
              <LockSimple size={17} style={{ color: 'var(--rl-accent)' }} aria-hidden="true" />
            ) : (
              <Scales size={17} style={{ color: 'var(--rl-accent)' }} aria-hidden="true" />
            )}
            <div>
              <h1 style={{ color: 'var(--rl-ink)' }} className="text-base font-semibold">
                {mode === 'privacy'
                  ? 'Draft Privacy Notice (Replaylab AI)'
                  : 'Draft Terms of Use (Replaylab AI)'}
              </h1>
              <p style={{ color: 'var(--rl-muted)' }} className="text-xs">
                Truthful disclosure of what Replaylab (
                <code className="font-mono text-[11px]">replaylab-ai</code>) stores locally vs
                forwards to upstream model providers.
              </p>
            </div>
          </div>

          <div
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-bg)',
            }}
            className="flex items-center gap-1 rounded-[3px] border p-0.5"
          >
            <button
              type="button"
              onClick={() => onModeChange('privacy')}
              style={
                mode === 'privacy'
                  ? {
                      backgroundColor: 'var(--rl-elevated)',
                      color: 'var(--rl-ink)',
                      borderColor: 'var(--rl-border-strong)',
                    }
                  : { color: 'var(--rl-muted)', borderColor: 'transparent' }
              }
              className="min-h-[44px] min-w-[44px] rounded-[2px] border px-3 py-2 text-xs font-medium"
            >
              Privacy (Draft)
            </button>
            <button
              type="button"
              onClick={() => onModeChange('terms')}
              style={
                mode === 'terms'
                  ? {
                      backgroundColor: 'var(--rl-elevated)',
                      color: 'var(--rl-ink)',
                      borderColor: 'var(--rl-border-strong)',
                    }
                  : { color: 'var(--rl-muted)', borderColor: 'transparent' }
              }
              className="min-h-[44px] min-w-[44px] rounded-[2px] border px-3 py-2 text-xs font-medium"
            >
              Terms (Draft)
            </button>
          </div>
        </div>

        {mode === 'privacy' ? (
          <article
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-elevated)',
              color: 'var(--rl-ink)',
            }}
            className="space-y-5 rounded-[3px] border p-5 text-xs leading-relaxed sm:p-6"
          >
            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">1. What is Stored Locally</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                By default, <code className="font-mono text-[11px]">@replaylab-ai/server</code>{' '}
                binds strictly to <code className="font-mono text-[11px]">127.0.0.1</code> and
                persists proxy traces inside{' '}
                <code className="font-mono text-[11px]">./data/replaylab.db</code> (or existing
                legacy <code className="font-mono text-[11px]">./data/rewind.db</code> if present).
                Stored records include HTTP path, timestamps, model identifier, redacted request
                headers, prompt messages, model completions, tool call payloads, recorded tool stub
                responses, latency, and token usage.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                Exported regression specifications are saved to{' '}
                <code className="font-mono text-[11px]">
                  .replaylab/tests/*.replaylab-test.json
                </code>{' '}
                on your local filesystem when export is enabled (or in ephemeral serverless{' '}
                <code className="font-mono text-[11px]">/tmp</code> storage during hosted Vercel
                previews). Your browser stores only your theme preference (
                <code className="font-mono text-[11px]">replaylab-theme</code>) in{' '}
                <code className="font-mono text-[11px]">localStorage</code>.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">2. Automatic Secret Redaction</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Before any request header, prompt message, tool output, or exported regression spec
                is written to SQLite or disk, Replaylab runs{' '}
                <code className="font-mono text-[11px]">redactObject</code> and{' '}
                <code className="font-mono text-[11px]">redactString</code>. Known secret headers
                (<code className="font-mono text-[11px]">authorization</code>,{' '}
                <code className="font-mono text-[11px]">x-api-key</code>,{' '}
                <code className="font-mono text-[11px]">proxy-authorization</code>,{' '}
                <code className="font-mono text-[11px]">cookie</code>,{' '}
                <code className="font-mono text-[11px]">set-cookie</code>,{' '}
                <code className="font-mono text-[11px]">x-replaylab-upstream-key</code>) are
                masked before storage, and common key formats (
                <code className="font-mono text-[11px]">sk-*</code>,{' '}
                <code className="font-mono text-[11px]">Bearer *</code>,{' '}
                <code className="font-mono text-[11px]">ghp_*</code>) are scrubbed.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                Optional temporary API keys entered in the Replay modal or CI Tests view travel in
                memory on request headers and are never persisted to SQLite.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">3. What is Sent Over the Network</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Built-in Sample Failure traces, step inspection, and{' '}
                <code className="font-mono text-[11px]">--offline</code> regression checks run
                entirely offline inside your local process with zero outbound network traffic.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                When your agent sends requests through{' '}
                <code className="font-mono text-[11px]">POST /v1/chat/completions</code>, when you
                execute a non-simulated live Replay, or when you trigger{' '}
                <strong style={{ color: 'var(--rl-ink)' }}>Run Live Against LLM</strong>, Replaylab
                forwards prompt messages and model parameters to your configured{' '}
                <code className="font-mono text-[11px]">OPENAI_BASE_URL</code> (default{' '}
                <code className="font-mono text-[11px]">https://api.openai.com/v1</code>) along
                with your authorization credentials. Replaylab itself sends zero telemetry, cookies,
                analytics, or crash reports to the project authors.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">4. Deleting Stored Traces &amp; Tests</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                You can remove individual runs or tests directly in the UI, or delete the local
                SQLite database file{' '}
                <code className="font-mono text-[11px]">./data/replaylab.db</code> and{' '}
                <code className="font-mono text-[11px]">.replaylab/tests/</code> directory at any
                time.
              </p>
            </section>
          </article>
        ) : (
          <article
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-elevated)',
              color: 'var(--rl-ink)',
            }}
            className="space-y-5 rounded-[3px] border p-5 text-xs leading-relaxed sm:p-6"
          >
            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">1. License &amp; Local Prototype Status</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Replaylab AI (<code className="font-mono text-[11px]">replaylab-ai</code>) is
                open-source software licensed under the MIT License and provided as a local-first
                debugging tool as-is without warranty of any kind. These Terms are a draft intended
                for local development and internal engineering use.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">2. Safe Replay Boundary</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Time-travel replay inside Replaylab substitutes recorded{' '}
                <code className="font-mono text-[11px]">tool_stub</code> responses from SQLite and
                does not invoke your application tool callbacks or external webhooks. However, any
                non-simulated replay or live regression test run sends prompts to your configured
                upstream model provider (
                <code className="font-mono text-[11px]">OPENAI_BASE_URL</code>), incurring normal
                provider API usage charges under your own account terms.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">3. Trace Hygiene &amp; Repository Commits</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                While Replaylab automatically redacts standard API key formats and authorization
                headers, prompt bodies and tool outputs can still contain proprietary business data
                or custom internal tokens. Review{' '}
                <code className="font-mono text-[11px]">
                  .replaylab/tests/*.replaylab-test.json
                </code>{' '}
                files before committing them to public repositories.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">4. Network Exposure</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Do not bind <code className="font-mono text-[11px]">@replaylab-ai/server</code> to
                a public interface (<code className="font-mono text-[11px]">0.0.0.0</code>) on an
                untrusted network without an authenticating reverse proxy, as trace inspection and
                local replay endpoints assume single-developer localhost access.
              </p>
            </section>
          </article>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onBackToTraces}
            style={{
              borderColor: 'var(--rl-border-strong)',
              backgroundColor: 'var(--rl-surface)',
              color: 'var(--rl-ink)',
            }}
            className="min-h-[44px] min-w-[44px] rounded-[3px] border px-4 py-2 text-xs font-medium"
          >
            Back to Traces Debugger
          </button>
        </div>
      </div>
    </main>
  );
}
