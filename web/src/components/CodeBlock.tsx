import React, { useState } from 'react';
import { Check, Copy } from '@phosphor-icons/react';

export function CodeBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="panel min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--rl-border)] pl-4 pr-1">
        <span className="min-w-0 text-xs font-medium text-[var(--rl-muted)]">{title}</span>
        <button type="button" onClick={() => void handleCopy()} className="btn btn-quiet px-3 text-xs">
          {copied ? (
            <Check size={14} className="text-[var(--rl-ok)]" aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre
        tabIndex={0}
        className="overflow-x-auto bg-[var(--rl-elevated)] p-4 font-mono text-xs leading-relaxed text-[var(--rl-ink)]"
      >
        {code}
      </pre>
    </div>
  );
}
