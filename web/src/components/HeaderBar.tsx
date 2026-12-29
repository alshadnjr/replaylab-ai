import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  MagnifyingGlass,
  Moon,
  Question,
  Sun,
} from '@phosphor-icons/react';

import { REPOSITORY_URL } from '../links';
import type { AppTab } from '../route';
import { Logo } from './Logo';

interface HeaderBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  testCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenPalette: () => void;
  onOpenSetup: () => void;
  proxyBaseUrl: string;
  publicDemo: boolean;
}

const TABS: Array<{ id: AppTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'runs', label: 'Runs' },
  { id: 'tests', label: 'CI tests' },
];

const SHORTCUTS = [
  ['Search and commands', isMac() ? '⌘ K' : 'Ctrl K'],
  ['Filter runs', '/'],
  ['Next or previous step', 'j  k'],
  ['Next or previous run', 'J  K'],
  ['Replay from step', 'r'],
  ['Change theme', 't'],
];

function isMac(): boolean {
  return /Mac|iPhone|iPad/.test(navigator.userAgent);
}

export function HeaderBar({
  activeTab,
  onTabChange,
  testCount,
  theme,
  onToggleTheme,
  onOpenPalette,
  onOpenSetup,
  proxyBaseUrl,
  publicDemo,
}: HeaderBarProps) {
  const [copied, setCopied] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const [marker, setMarker] = useState<{ x: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () => {
      const tab = nav.querySelector<HTMLElement>('[aria-current="page"]');
      setMarker(tab ? { x: tab.offsetLeft, width: tab.offsetWidth } : null);
    };
    measure();
    // Tabs change width when the font arrives or the test count changes.
    const observer = new ResizeObserver(measure);
    nav.querySelectorAll('button').forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [activeTab]);

  const handleCopyBaseUrl = async () => {
    try {
      await navigator.clipboard.writeText(proxyBaseUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-[var(--rl-border)] bg-[var(--rl-surface)] px-3 py-1.5 sm:px-5">
      <button
        type="button"
        onClick={() => onTabChange('overview')}
        className="rl-brand flex min-h-[44px] items-center gap-1.5 rounded-ctl text-base font-semibold tracking-tight"
      >
        <Logo />
        Replaylab
      </button>

      <nav
        ref={navRef}
        aria-label="Main"
        className="relative order-last flex w-full items-center sm:order-none sm:mr-auto sm:w-auto"
      >
        {marker && (
          <span
            aria-hidden="true"
            style={{ width: marker.width, transform: `translateX(${marker.x}px)` }}
            className="rl-tab-marker absolute inset-y-1 left-0 rounded-ctl bg-[var(--rl-hover)]"
          />
        )}
        {TABS.map(({ id, label }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-ctl px-3.5 text-sm font-medium sm:flex-none ${
                active ? 'text-[var(--rl-ink)]' : 'text-[var(--rl-muted)] hover:text-[var(--rl-ink)]'
              }`}
            >
              {label}
              {id === 'tests' && testCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[var(--rl-muted)]">{testCount}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-1.5">
        {!publicDemo && (
          <button
            type="button"
            onClick={() => void handleCopyBaseUrl()}
            aria-label={`Copy base URL ${proxyBaseUrl}`}
            className="btn btn-quiet hidden px-3 font-mono text-xs xl:inline-flex"
          >
            {proxyBaseUrl}
            {copied ? (
              <Check size={14} className="text-[var(--rl-ok)]" aria-hidden="true" />
            ) : (
              <Copy size={14} aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Search and commands"
          className="btn px-3 text-[var(--rl-muted)] lg:min-w-[13rem] lg:justify-between"
        >
          <MagnifyingGlass size={16} aria-hidden="true" />
          <span className="hidden flex-1 text-left font-normal lg:inline">Search</span>
          <kbd className="hidden lg:inline-flex">{isMac() ? '⌘ K' : 'Ctrl K'}</kbd>
        </button>

        <div
          className="relative"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowHelp(false);
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setShowHelp(false);
          }}
        >
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-label="Help"
            aria-expanded={showHelp}
            className="btn btn-quiet px-0"
          >
            <Question size={18} aria-hidden="true" />
          </button>
          {showHelp && (
            <div
              tabIndex={-1}
              className="rl-panel-enter absolute right-0 mt-2 w-[19rem] max-w-[calc(100vw-1.5rem)] origin-top-right rounded-panel border border-[var(--rl-border-strong)] bg-[var(--rl-elevated)] p-4 text-sm outline-none max-sm:-right-12"
            >
              <div className="mb-3 font-semibold">Keyboard shortcuts</div>
              <dl className="space-y-2">
                {SHORTCUTS.map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between gap-3">
                    <dt className="text-[var(--rl-muted)]">{label}</dt>
                    <dd>
                      <kbd className="whitespace-pre">{keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-x-5 border-t border-[var(--rl-border)] pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowHelp(false);
                    onOpenSetup();
                  }}
                  className="link"
                >
                  Setup guide
                </button>
                <a href={REPOSITORY_URL} className="link">
                  GitHub
                </a>
                {(['privacy', 'terms'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setShowHelp(false);
                      onTabChange(tab);
                    }}
                    className="link capitalize"
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="btn btn-quiet px-0"
        >
          {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}
