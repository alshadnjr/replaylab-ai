import React from 'react';
import { ArrowDown, Check, Scissors } from '@phosphor-icons/react';
import { REPOSITORY_URL } from '../links';
import { INSTALL, connectSnippet } from '../snippets';
import { CodeBlock } from './CodeBlock';

interface OverviewViewProps {
  proxyBaseUrl: string;
  publicDemo: boolean;
  demoLoading: boolean;
  onOpenFailedRun: () => void;
  onOpenSetup: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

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

const COMPARISON_HEADINGS = ['Tool', 'How it records', 'Where data lives', 'Replay', 'CI', 'What you run'];

const SAFETY = [
  {
    title: 'Recordings stay on your computer.',
    text: 'They are saved in one local file. Replaylab sends no usage data to anyone.',
  },
  {
    title: 'Keys and card numbers are masked before saving.',
    text: 'This cannot catch everything. Names and unusual secrets stay in, so read a test file before you commit it.',
  },
  {
    title: 'Replay never runs your tools.',
    text: 'It uses the recorded tool results again. A tool that was never recorded gets a marked placeholder.',
  },
  {
    title: 'Tests in CI do run your agent’s own tools.',
    text: 'Send tool calls to the recording when you want those replaced too. The README shows how.',
  },
];

/** The hero shows the product's subject: a real sample run, failed, on crumpled paper. */
function FailedRunSheet() {
  return (
    <figure
      aria-label="Sample of a failed agent run"
      className="sheet sheet-crumpled rl-land rl-land-angle px-7 py-9 sm:px-10 sm:py-12"
    >
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-current pb-3">
        <span className="text-base font-semibold">Refund support agent</span>
        <span className="font-mono text-xs font-semibold text-[var(--sheet-err)]">Failed</span>
      </div>
      <dl className="mt-5 space-y-5 text-sm">
        <div>
          <dt className="font-medium text-[var(--sheet-muted)]">Customer</dt>
          <dd className="mt-1">Order ORD-9041 arrived damaged. Should we refund it?</dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--sheet-muted)]">Tool, lookup_order</dt>
          <dd className="mt-1 font-mono text-xs">damaged_on_arrival, 84.5 USD</dd>
        </div>
        <div>
          <dt className="font-medium text-[var(--sheet-muted)]">Agent</dt>
          <dd className="mt-1 break-all font-mono text-xs leading-relaxed">
            Sure! Here is the refund payload:
            <br />
            {'{"orderId":"ORD-9041","eligible":true,"refundAmountUsd":84.'}
          </dd>
        </div>
      </dl>
      <figcaption className="mt-5 flex items-start gap-2 border-t border-dashed border-current pt-3 text-xs font-medium text-[var(--sheet-err)]">
        <Scissors size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        The JSON is cut off, so the next program crashed.
      </figcaption>
    </figure>
  );
}

function DiffLine({ kind, children }: { kind: 'old' | 'new'; children: React.ReactNode }) {
  return (
    <div
      className="flex gap-3 whitespace-pre-wrap break-words"
      style={{ color: kind === 'old' ? 'var(--sheet-err)' : 'var(--sheet-ok)' }}
    >
      <span aria-hidden="true">{kind === 'old' ? '-' : '+'}</span>
      <span className="sr-only">{kind === 'old' ? 'Before:' : 'After:'}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

const STEPS = [
  {
    title: 'Record',
    text: 'Point your OpenAI client at Replaylab. Every model call and tool result is saved, in order, with timings and tokens.',
    proof: (
      <>
        <p className="mb-3 font-sans text-sm font-medium text-[var(--sheet-muted)]">
          The only change in your agent
        </p>
        <DiffLine kind="old">{"baseURL: 'https://api.openai.com/v1'"}</DiffLine>
        <DiffLine kind="new">{"baseURL: 'http://127.0.0.1:4100/v1'"}</DiffLine>
      </>
    ),
  },
  {
    title: 'Replay',
    text: 'Open the step that broke and try another prompt or model. The recorded tool results are used again, so no real refund goes out.',
    proof: (
      <>
        <p className="mb-3 font-sans text-sm font-medium text-[var(--sheet-muted)]">
          A stricter prompt at step 3
        </p>
        <DiffLine kind="old">Look up orders and return refund eligibility.</DiffLine>
        <DiffLine kind="new">Respond with STRICT valid JSON matching the schema.</DiffLine>
        <p className="mt-4 break-all border-t border-[var(--sheet-line)] pt-4">
          {'{"orderId":"ORD-9041","eligible":true,"refundAmountUsd":84.5,"currency":"USD"}'}
        </p>
      </>
    ),
  },
  {
    title: 'Test',
    text: 'Save the fix as a test. In CI your real agent runs against the recorded replies: no API key, no cost, the same result every time.',
    proof: (
      <>
        <p className="mb-3 font-sans text-sm font-medium text-[var(--sheet-muted)]">
          Refund agent, sample test
        </p>
        <ul className="space-y-2.5">
          {['The call succeeds', 'The answer is valid JSON', 'It mentions ORD-9041', 'It uses at most 1500 tokens'].map(
            (rule) => (
              <li key={rule} className="flex items-center gap-3 font-sans text-base">
                <Check size={18} weight="bold" className="text-[var(--sheet-ok)]" aria-hidden="true" />
                {rule}
              </li>
            )
          )}
        </ul>
      </>
    ),
  },
];

export function OverviewView({
  proxyBaseUrl,
  publicDemo,
  demoLoading,
  onOpenFailedRun,
  onOpenSetup,
  onOpenPrivacy,
  onOpenTerms,
}: OverviewViewProps) {
  return (
    <main className="min-w-0 flex-1 overflow-y-auto overflow-x-clip">
      <div className="rl-paper">
        <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
          <section className="grid items-center gap-12 pb-20 pt-12 lg:min-h-[calc(100vh-8rem)] lg:grid-cols-12 lg:gap-10 lg:pb-24">
            <div className="min-w-0 lg:col-span-7">
              <h1 className="rl-rise text-hero font-semibold text-[var(--rl-ink)]">
                Turn a failed agent run into a CI test.
              </h1>
              <p
                style={{ '--delay': '90ms' } as React.CSSProperties}
                className="rl-rise mt-7 max-w-[34rem] text-lg text-[var(--rl-muted)]"
              >
                Replaylab records your AI agent, lets you fix the step that broke, and keeps it
                fixed.
              </p>
              <div
                style={{ '--delay': '160ms' } as React.CSSProperties}
                className="rl-rise mt-9 flex flex-wrap items-center gap-3"
              >
                <button
                  type="button"
                  onClick={onOpenFailedRun}
                  disabled={demoLoading}
                  className="btn btn-primary btn-lg"
                >
                  {demoLoading ? 'Loading samples...' : 'Open a failed run'}
                </button>
                <button type="button" onClick={onOpenSetup} className="btn btn-lg">
                  Set up with my agent
                </button>
              </div>
            </div>
            <div className="mx-auto w-full max-w-[30rem] lg:col-span-5">
              <FailedRunSheet />
            </div>
          </section>

          <section aria-labelledby="how-title" className="pb-24">
            <div className="flex items-end justify-between gap-6 pb-8">
              <h2 id="how-title" className="max-w-[18ch] text-2xl font-semibold">
                Three steps from crumpled to clean
              </h2>
              <ArrowDown size={28} className="mb-1 shrink-0 text-[var(--rl-accent)]" aria-hidden="true" />
            </div>
            <ol className="rl-stack space-y-6">
              {STEPS.map((step, index) => (
                <li key={step.title} style={{ '--i': index } as React.CSSProperties}>
                  <article
                    style={{ '--crumple': [1, 0.45, 0][index] } as React.CSSProperties}
                    className="sheet grid gap-8 px-6 py-9 sm:px-12 sm:py-14 lg:min-h-[25rem] lg:grid-cols-2 lg:items-center lg:gap-16"
                  >
                    <div>
                      <h3 className="flex items-baseline gap-4 text-2xl font-semibold">
                        <span className="font-mono font-medium text-[var(--sheet-accent)]">
                          {index + 1}
                        </span>
                        {step.title}
                      </h3>
                      <p className="mt-4 max-w-[36ch] text-lg font-normal text-[var(--sheet-muted)]">
                        {step.text}
                      </p>
                    </div>
                    <div
                      style={{ backgroundColor: 'var(--sheet-bg)', borderColor: 'var(--sheet-line)' }}
                      className="min-w-0 rounded-ctl border p-5 font-mono text-xs leading-relaxed sm:p-7"
                    >
                      {step.proof}
                    </div>
                  </article>
                </li>
              ))}
            </ol>
          </section>

          <section
            aria-labelledby="safety-title"
            className="rl-reveal grid gap-10 border-t border-[var(--rl-border-strong)] py-20 lg:grid-cols-12"
          >
            <h2 id="safety-title" className="max-w-[14ch] text-2xl font-semibold lg:col-span-5">
              What happens to your data
            </h2>
            <ul className="space-y-7 lg:col-span-7">
              {SAFETY.map((item) => (
                <li key={item.title} className="max-w-[60ch]">
                  <strong className="block text-lg font-semibold">{item.title}</strong>
                  <span className="mt-1 block text-base text-[var(--rl-muted)]">{item.text}</span>
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-labelledby="connect-title"
            className="rl-reveal grid items-center gap-10 border-t border-[var(--rl-border-strong)] py-20 lg:grid-cols-2"
          >
            <div>
              <h2 id="connect-title" className="max-w-[16ch] text-2xl font-semibold">
                {publicDemo ? 'Run it on your computer' : 'Change one line'}
              </h2>
              <p className="mt-4 max-w-[46ch] text-base text-[var(--rl-muted)]">
                {publicDemo
                  ? 'It is free and open source. You need Node.js 22.5 or newer. There is no Docker and no database to install.'
                  : 'New runs appear in the app by themselves. It works with streaming too.'}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <button type="button" onClick={onOpenSetup} className="btn btn-primary btn-lg">
                  Start the setup
                </button>
                <a href={REPOSITORY_URL} className="btn btn-lg">
                  Read the guide on GitHub
                </a>
              </div>
            </div>
            <CodeBlock
              title={publicDemo ? 'Install and start' : 'Node.js'}
              code={publicDemo ? INSTALL : connectSnippet('node', proxyBaseUrl)}
            />
          </section>

          <section
            aria-labelledby="compare-title"
            className="border-t border-[var(--rl-border-strong)] py-20"
          >
            <h2 id="compare-title" className="text-xl font-semibold">
              Compared with other tools
            </h2>
            <p className="mt-2 max-w-[70ch] text-sm text-[var(--rl-muted)]">
              Based on each project&apos;s public documentation when this page was written.
              Projects change, so check their own sites before you decide.
            </p>
            <div
              tabIndex={0}
              role="region"
              aria-label="Comparison table"
              className="panel mt-6 w-full overflow-x-auto"
            >
              <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--rl-border-strong)] text-[var(--rl-muted)]">
                    {COMPARISON_HEADINGS.map((heading) => (
                      <th key={heading} scope="col" className="px-4 py-3 font-medium">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rl-border)]">
                  {COMPARISON_ROWS.map((row, index) => (
                    <tr key={row.tool} className={index === 0 ? 'bg-[var(--rl-accent-soft)]' : ''}>
                      <th scope="row" className="px-4 py-3 font-semibold">
                        {row.tool}
                      </th>
                      <td className="px-4 py-3">{row.capture}</td>
                      <td className="px-4 py-3">{row.storage}</td>
                      <td className="px-4 py-3">{row.replaySafety}</td>
                      <td className="px-4 py-3">{row.ciWorkflow}</td>
                      <td className="px-4 py-3">{row.footprint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <footer className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-t border-[var(--rl-border-strong)] py-6 text-sm text-[var(--rl-muted)]">
            <span>Replaylab AI, open source under the MIT licence.</span>
            <span className="flex flex-wrap gap-x-6">
              <button type="button" onClick={onOpenPrivacy} className="link text-[var(--rl-ink)]">
                Privacy (draft)
              </button>
              <button type="button" onClick={onOpenTerms} className="link text-[var(--rl-ink)]">
                Terms (draft)
              </button>
              <a href={REPOSITORY_URL} className="link text-[var(--rl-ink)]">
                GitHub
              </a>
            </span>
          </footer>
        </div>
      </div>
    </main>
  );
}
