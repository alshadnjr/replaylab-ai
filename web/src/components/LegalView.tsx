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
                What Replaylab stores, what it sends, and to whom. This is a draft that a lawyer
                has not reviewed.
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
              <h2 className="text-sm font-semibold">The Public Demo Website</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                The demo at replaylab-ai.vercel.app only shows made-up sample runs. Its model proxy
                is turned off, it refuses API keys and imported runs, and it never calls a model.
                If you change something, your copy is kept in your browser tab and deleted when you
                close it. The tab sends that copy with each request, and the server does not store
                it. The demo sets no cookies. Do not type private information into it. Vercel hosts it and handles technical data such
                as your IP address under its own privacy policy.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                The sections below are about running Replaylab on your own computer.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">1. What is Stored Locally</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                By default, <code className="font-mono text-xs">@replaylab-ai/server</code>{' '}
                binds strictly to <code className="font-mono text-xs">127.0.0.1</code> and
                persists proxy traces inside{' '}
                <code className="font-mono text-xs">./data/replaylab.db</code> (or existing
                legacy <code className="font-mono text-xs">./data/rewind.db</code> if present).
                Stored records include HTTP path, timestamps, model identifier, redacted request
                headers, prompt messages, model completions, tool call payloads, recorded tool stub
                responses, latency, and token usage.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                Exported regression specifications are saved to{' '}
                <code className="font-mono text-xs">
                  .replaylab/tests/*.replaylab-test.json
                </code>{' '}
                on your local filesystem when export is enabled. Your browser stores only your theme preference (
                <code className="font-mono text-xs">replaylab-theme</code>) in{' '}
                <code className="font-mono text-xs">localStorage</code>.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">2. Automatic Secret Redaction</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Before any request header, prompt message, tool output, or exported regression spec
                is written to SQLite or disk, Replaylab masks the secrets it recognises. Known secret headers
                (<code className="font-mono text-xs">authorization</code>,{' '}
                <code className="font-mono text-xs">x-api-key</code>,{' '}
                <code className="font-mono text-xs">proxy-authorization</code>,{' '}
                <code className="font-mono text-xs">cookie</code>,{' '}
                <code className="font-mono text-xs">set-cookie</code>,{' '}
                <code className="font-mono text-xs">x-replaylab-upstream-key</code>) are
                masked before storage, and common key formats (
                <code className="font-mono text-xs">sk-*</code>,{' '}
                <code className="font-mono text-xs">Bearer *</code>,{' '}
                <code className="font-mono text-xs">ghp_*</code>, Stripe, Slack, AWS, Google, and
                others), card numbers, and fields named like a password or secret are masked too.
                This cannot catch everything: names, emails, addresses, and unusual secrets stay in
                the recording.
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
                <code className="font-mono text-xs">--offline</code> regression checks run
                entirely offline inside your local process with zero outbound network traffic.
              </p>
              <p style={{ color: 'var(--rl-muted)' }}>
                When your agent sends requests through{' '}
                <code className="font-mono text-xs">POST /v1/chat/completions</code>, when you
                execute a non-simulated live Replay, or when you trigger{' '}
                <strong style={{ color: 'var(--rl-ink)' }}>Run Against Real Model</strong>, Replaylab
                forwards prompt messages and model parameters to your configured{' '}
                <code className="font-mono text-xs">OPENAI_BASE_URL</code> (default{' '}
                <code className="font-mono text-xs">https://api.openai.com/v1</code>) along
                with your authorization credentials. Replaylab sends no
                telemetry, analytics, or crash reports to its authors.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">4. Deleting Stored Traces &amp; Tests</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                You can remove individual runs or tests directly in the UI, or delete the local
                SQLite database file{' '}
                <code className="font-mono text-xs">./data/replaylab.db</code> and{' '}
                <code className="font-mono text-xs">.replaylab/tests/</code> directory at any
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
                Replaylab AI (<code className="font-mono text-xs">replaylab-ai</code>) is
                open-source software licensed under the MIT License and provided as a local-first
                debugging tool as-is without warranty of any kind. These Terms are a draft intended
                for local development and internal engineering use.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">2. Safe Replay Boundary</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Time-travel replay inside Replaylab substitutes recorded{' '}
                <code className="font-mono text-xs">tool_stub</code> responses from SQLite and
                does not invoke your application tool callbacks or external webhooks. However, any
                non-simulated replay or live regression test run sends prompts to your configured
                upstream model provider (
                <code className="font-mono text-xs">OPENAI_BASE_URL</code>), incurring normal
                provider API usage charges under your own account terms.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">3. Trace Hygiene &amp; Repository Commits</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                While Replaylab automatically redacts standard API key formats and authorization
                headers, prompt bodies and tool outputs can still contain proprietary business data
                or custom internal tokens. Review{' '}
                <code className="font-mono text-xs">
                  .replaylab/tests/*.replaylab-test.json
                </code>{' '}
                files before committing them to public repositories.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-semibold">4. Network Exposure</h2>
              <p style={{ color: 'var(--rl-muted)' }}>
                Replaylab refuses to listen on a network address unless{' '}
                <code className="font-mono text-xs">REPLAYLAB_ACCESS_TOKEN</code> is set. Everyone
                with that token sees every recorded run, so share it only with your team and use
                HTTPS in front of it.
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
