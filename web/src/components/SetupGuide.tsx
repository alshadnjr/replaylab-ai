import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle, Circle, X } from '@phosphor-icons/react';
import type { AgentRun } from '@replaylab-ai/shared';
import { INSTALL, connectSnippet, type AgentLanguage } from '../snippets';
import { CodeBlock } from './CodeBlock';
import { Modal } from './Modal';

interface SetupGuideProps {
  publicDemo: boolean;
  proxyBaseUrl: string;
  runs: AgentRun[];
  onOpenSample: () => void;
  onOpenRun: (runId: string) => void;
  onClose: () => void;
}

type StepId = 'goal' | 'language' | 'install' | 'connect' | 'run';
type Goal = 'sample' | 'connect';

function Choice<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: Array<{ value: T; label: string; hint: string }>;
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby="setup-title" className="space-y-2.5">
      {options.map((option, index) => {
        const chosen = value === option.value;
        return (
          <label
            key={option.value}
            className={`flex min-h-[64px] cursor-pointer items-center gap-4 rounded-ctl border px-4 py-3 transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--rl-signal)] ${
              chosen
                ? 'border-[var(--rl-accent)] bg-[var(--rl-accent-soft)]'
                : 'border-[var(--rl-border)] bg-[var(--rl-elevated)] hover:border-[var(--rl-border-strong)]'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={chosen}
              data-autofocus={(value ? chosen : index === 0) || undefined}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium">{option.label}</span>
              <span className="block text-sm text-[var(--rl-muted)]">{option.hint}</span>
            </span>
            {chosen ? (
              <CheckCircle size={24} weight="fill" className="rl-toast-enter shrink-0 text-[var(--rl-accent)]" aria-hidden="true" />
            ) : (
              <Circle size={24} className="shrink-0 text-[var(--rl-border-strong)]" aria-hidden="true" />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** One decision per screen, with a progress bar and one main button. */
export function SetupGuide({
  publicDemo,
  proxyBaseUrl,
  runs,
  onOpenSample,
  onOpenRun,
  onClose,
}: SetupGuideProps) {
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [language, setLanguage] = useState<AgentLanguage | null>(null);
  const runsAtStart = useRef(new Set(runs.map((run) => run.id)));
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const steps: StepId[] = publicDemo
    ? ['goal', 'language', 'install', 'connect']
    : ['goal', 'language', 'connect', 'run'];
  const current = steps[step]!;
  const newRun = runs.find((run) => run.source === 'proxy' && !runsAtStart.current.has(run.id));

  useEffect(() => {
    if (step > 0) headingRef.current?.focus();
  }, [step]);

  const isLast = step === steps.length - 1;
  const canContinue =
    current === 'goal' ? goal !== null : current === 'language' ? language !== null : true;

  const handleContinue = () => {
    if (current === 'goal' && goal === 'sample') {
      onOpenSample();
    } else if (current === 'run' && newRun) {
      onOpenRun(newRun.id);
    } else if (isLast) {
      onClose();
    } else {
      setStep(step + 1);
    }
  };

  const titles: Record<StepId, string> = {
    goal: 'What would you like to do first?',
    language: 'What is your agent written in?',
    install: 'Start Replaylab on your computer',
    connect: 'Send your agent through Replaylab',
    run: newRun ? 'Your first run is here' : 'Run your agent once',
  };

  return (
    <Modal labelledBy="setup-title" onClose={onClose}>
      <div className="rl-panel-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-panel border border-[var(--rl-border-strong)] bg-[var(--rl-surface)] text-[var(--rl-ink)]">
        <div className="flex items-center gap-4 px-5 pt-4">
          <div
            role="progressbar"
            aria-label="Setup progress"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={step + 1}
            className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--rl-hover)]"
          >
            <div
              style={{ transform: `scaleX(${(step + 1) / steps.length})` }}
              className="h-full origin-left rounded-full bg-[var(--rl-cta)] transition-transform duration-300 ease-out"
            />
          </div>
          <button type="button" onClick={onClose} aria-label="Close setup" className="btn btn-quiet px-0">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div key={current} className="rl-panel-enter flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-4 sm:px-8">
          <h2
            id="setup-title"
            ref={headingRef}
            tabIndex={-1}
            className="text-xl font-semibold outline-none"
          >
            {titles[current]}
          </h2>

          {current === 'goal' && (
            <Choice<Goal>
              name="goal"
              value={goal}
              onChange={setGoal}
              options={[
                {
                  value: 'sample',
                  label: 'Look at a failed run',
                  hint: 'Uses sample data. Nothing to install or connect.',
                },
                {
                  value: 'connect',
                  label: 'Connect my own agent',
                  hint: 'Takes a few minutes. You change one line of code.',
                },
              ]}
            />
          )}

          {current === 'language' && (
            <Choice<AgentLanguage>
              name="language"
              value={language}
              onChange={setLanguage}
              options={[
                { value: 'node', label: 'JavaScript or TypeScript', hint: 'With the openai package' },
                { value: 'python', label: 'Python', hint: 'With the openai package' },
                { value: 'other', label: 'Something else', hint: 'Anything that speaks the OpenAI API' },
              ]}
            />
          )}

          {current === 'install' && (
            <>
              <p className="text-base text-[var(--rl-muted)]">
                This page is only a demo and cannot record. Paste these lines into a terminal. You
                need Node.js 22.5 or newer.
              </p>
              <CodeBlock title="Terminal" code={INSTALL} />
            </>
          )}

          {current === 'connect' && (
            <>
              <p className="text-base text-[var(--rl-muted)]">
                {language === 'other'
                  ? 'Set this variable before you start your agent, or set the base URL in its settings.'
                  : 'Change the base URL where your agent creates its OpenAI client.'}
              </p>
              <CodeBlock
                title={language === 'other' ? 'Terminal' : language === 'python' ? 'Python' : 'JavaScript'}
                code={connectSnippet(language ?? 'node', proxyBaseUrl)}
              />
              {publicDemo && (
                <p className="text-sm text-[var(--rl-muted)]">
                  Then run your agent once and open http://127.0.0.1:4100. Its run will be in the
                  list.
                </p>
              )}
            </>
          )}

          {current === 'run' && (
            <div role="status" className="panel flex items-center gap-4 bg-[var(--rl-elevated)] p-5">
              {newRun ? (
                <>
                  <CheckCircle size={28} weight="fill" className="rl-toast-enter shrink-0 text-[var(--rl-ok)]" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-medium">{newRun.name}</span>
                    <span className="block text-sm text-[var(--rl-muted)]">
                      {newRun.stepCount} {newRun.stepCount === 1 ? 'step' : 'steps'} recorded
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <Circle size={28} className="shrink-0 text-[var(--rl-border-strong)]" aria-hidden="true" />
                  <span className="text-base">
                    Waiting for the first model call. This page updates by itself.
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--rl-border)] px-5 py-4 sm:px-8">
          {step > 0 ? (
            <button type="button" onClick={() => setStep(step - 1)} className="btn btn-quiet px-3">
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </button>
          ) : (
            <button type="button" onClick={onClose} className="btn btn-quiet px-3">
              Skip setup
            </button>
          )}
          <button
            type="button"
            onClick={handleContinue}
            disabled={!canContinue}
            className="btn btn-primary min-w-[9rem]"
          >
            {current === 'goal' && goal === 'sample'
              ? 'Open the run'
              : current === 'run' && newRun
                ? 'Open this run'
                : isLast
                  ? 'Finish'
                  : 'Continue'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
