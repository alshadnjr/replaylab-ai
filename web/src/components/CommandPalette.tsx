import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { Modal } from './Modal';

export interface Command {
  id: string;
  group: 'Go to' | 'Do' | 'Runs';
  label: string;
  hint?: string;
  run: () => void;
}

/** Cmd/Ctrl+K: every page, action, and run from the keyboard. */
export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return commands.filter((command) => {
      const text = `${command.group} ${command.label} ${command.hint ?? ''}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [commands, query]);
  const activeIndex = Math.min(active, matches.length - 1);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const choose = (command: Command | undefined) => {
    if (!command) return;
    onClose();
    command.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length === 0) return;
      const move = e.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + move + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(matches[activeIndex]);
    }
  };

  return (
    <Modal labelledBy="palette-label" onClose={onClose}>
      <div className="rl-panel-enter mb-auto mt-[8vh] flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-panel border border-[var(--rl-border-strong)] bg-[var(--rl-surface)] text-[var(--rl-ink)]">
        <div className="flex items-center gap-3 border-b border-[var(--rl-border)] px-4">
          <MagnifyingGlass size={18} className="shrink-0 text-[var(--rl-muted)]" aria-hidden="true" />
          <label id="palette-label" htmlFor="palette-input" className="sr-only">
            Search pages, actions and runs
          </label>
          <input
            id="palette-input"
            data-autofocus
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={matches[activeIndex] ? `cmd-${matches[activeIndex].id}` : undefined}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search pages, actions and runs"
            className="min-h-[56px] w-full bg-transparent text-base outline-none placeholder:text-[var(--rl-muted)] focus-visible:outline-none"
          />
          <kbd>Esc</kbd>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
          {matches.map((command, index) => (
            <React.Fragment key={command.id}>
              {command.group !== matches[index - 1]?.group && (
                <div role="presentation" className="px-3 pb-1 pt-3 text-xs font-medium text-[var(--rl-muted)]">
                  {command.group}
                </div>
              )}
              <div
                id={`cmd-${command.id}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseMove={() => setActive(index)}
                onClick={() => choose(command)}
                className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-4 rounded-ctl px-3 text-sm ${
                  index === activeIndex ? 'bg-[var(--rl-accent-soft)]' : ''
                }`}
              >
                <span className="min-w-0 truncate">{command.label}</span>
                {command.hint && (
                  <span className="shrink-0 font-mono text-xs text-[var(--rl-muted)]">{command.hint}</span>
                )}
              </div>
            </React.Fragment>
          ))}
          {matches.length === 0 && (
            <p role="status" className="px-3 py-8 text-center text-sm text-[var(--rl-muted)]">
              Nothing matches “{query}”.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
