import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle, Scissors, Wrench } from '@phosphor-icons/react';

const BROKEN = [
  ['Order', 'ORD-9041'],
  ['Refund', 'Yes'],
  ['Amount', '84.'],
];
const FIXED = [
  ['Order', 'ORD-9041'],
  ['Refund', 'Yes'],
  ['Amount', '84.50 USD'],
  ['Reason', 'Arrived damaged'],
];

function Answer({ title, rows, tone }: { title: string; rows: string[][]; tone: 'err' | 'ok' }) {
  const color = `var(--sheet-${tone})`;
  return (
    <section className="min-w-0 border-t-2 pt-3" style={{ borderColor: color }}>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold" style={{ color }}>
        {tone === 'ok' ? (
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
        ) : (
          <Scissors size={18} aria-hidden="true" />
        )}
        {title}
      </h3>
      <dl className="mt-2 space-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap gap-x-2">
            <dt className="text-[var(--sheet-muted)]">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The first thing a visitor can do: press one button and watch a broken answer get fixed.
 * It shows the prepared sample run, so no model is called, and the page smooths out.
 */
export function TryItSheet() {
  const [isFixed, setIsFixed] = useState(false);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const touched = useRef(false);

  useEffect(() => {
    if (touched.current && isFixed) resultRef.current?.focus({ preventScroll: true });
  }, [isFixed]);

  const toggle = (next: boolean) => {
    touched.current = true;
    setIsFixed(next);
  };

  return (
    <section
      aria-label="Try it with an example"
      className={`sheet sheet-crumpled rl-land rl-land-angle px-6 py-7 sm:px-10 sm:py-11 ${isFixed ? 'sheet-smooth' : ''}`}
    >
      <p className="text-sm font-medium text-[var(--sheet-muted)]">A customer asks your AI</p>
      <p className="mt-1 text-lg font-medium">My order arrived damaged. Can I get a refund?</p>

      <div className="mt-5 grid grid-cols-2 gap-4 sm:mt-6 sm:min-h-[8.75rem] sm:gap-5">
        <Answer title="Broken answer" rows={BROKEN} tone="err" />
        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
          {isFixed ? (
            <div className="rl-panel-enter">
              <Answer title="Fixed answer" rows={FIXED} tone="ok" />
            </div>
          ) : (
            <p className="border-t-2 border-dashed border-[var(--sheet-line)] pt-3 text-sm text-[var(--sheet-muted)]">
              The answer stopped half way, so the shop’s program crashed.
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 sm:mt-6 sm:min-h-[7.25rem]">
        {isFixed ? (
          <>
            <p className="rl-panel-enter text-sm">
              The fix is one more line in the AI’s instructions, “Reply only with valid JSON”. Save
              it as a test, and you will know if it breaks again.
            </p>
            <button
              type="button"
              onClick={() => toggle(false)}
              className="mt-1 inline-flex min-h-[44px] items-center text-sm font-medium text-[var(--sheet-accent)] underline underline-offset-4"
            >
              Show the broken one again
            </button>
          </>
        ) : (
          <button type="button" onClick={() => toggle(true)} className="btn btn-primary btn-lg w-full">
            <Wrench size={20} aria-hidden="true" />
            Fix it
          </button>
        )}
      </div>
      <p className="mt-3 text-xs text-[var(--sheet-muted)]">
        A prepared example. No AI is called here.
      </p>
    </section>
  );
}
