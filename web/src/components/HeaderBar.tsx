import React, { useState } from 'react';
import {
  ArrowCounterClockwise,
  BookOpen,
  Check,
  ClockCounterClockwise,
  Copy,
  Database,
  Flask,
  GithubLogo,
  Moon,
  Question,
  Sun,
} from '@phosphor-icons/react';

import { REPOSITORY_URL } from '../links';
import type { AppTab } from '../route';

interface HeaderBarProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  testCount: number;
  hasDemoRuns: boolean;
  demoLoading: boolean;
  onLoadDemo: () => void;
  onClearDemo: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  proxyBaseUrl: string;
  publicDemo: boolean;
}

export function HeaderBar({
  activeTab,
  onTabChange,
  testCount,
  hasDemoRuns,
  demoLoading,
  onLoadDemo,
  onClearDemo,
  theme,
  onToggleTheme,
  proxyBaseUrl,
  publicDemo,
}: HeaderBarProps) {
  const [copied, setCopied] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const handleCopyBaseUrl = async () => {
    try {
      await navigator.clipboard.writeText(proxyBaseUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  const navBtn = (id: AppTab, label: string, icon: React.ReactNode, badge?: number) => {
    const active = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onTabChange(id)}
        aria-current={active ? 'page' : undefined}
        style={{
          backgroundColor: active ? 'var(--rl-elevated)' : 'transparent',
          color: active ? 'var(--rl-ink)' : 'var(--rl-muted)',
          borderColor: active ? 'var(--rl-border-strong)' : 'transparent',
        }}
        className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3 py-1.5 text-xs font-medium hover:text-[var(--rl-ink)]"
      >
        {icon}
        <span>{label}</span>
        {badge !== undefined && (
          <span
            style={{
              backgroundColor: 'var(--rl-surface)',
              borderColor: 'var(--rl-border)',
              color: 'var(--rl-ink)',
            }}
            className="tabular-nums rounded-[2px] border px-1 font-mono text-xs"
          >
            {badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <header
      style={{
        backgroundColor: 'var(--rl-surface)',
        borderColor: 'var(--rl-border)',
      }}
      className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onTabChange('overview')}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 whitespace-nowrap text-left"
        >
          <span
            style={{
              borderColor: 'var(--rl-accent)',
              backgroundColor: 'var(--rl-accent-soft)',
              color: 'var(--rl-accent)',
            }}
            className="flex h-7 w-7 items-center justify-center rounded-[3px] border"
          >
            <ArrowCounterClockwise size={15} weight="bold" aria-hidden="true" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-[var(--rl-ink)]">
                Replaylab
              </span>
              <span
                style={{
                  borderColor: 'var(--rl-border)',
                  backgroundColor: 'var(--rl-elevated)',
                  color: 'var(--rl-muted)',
                }}
                className="rounded-[2px] border px-1.5 py-0.5 font-mono text-xs"
              >
                replaylab-ai
              </span>
            </span>
            <span className="hidden text-xs text-[var(--rl-muted)] md:block">
              Turn a failed agent run into a CI test.
            </span>
          </span>
        </button>

        <nav
          style={{
            backgroundColor: 'var(--rl-bg)',
            borderColor: 'var(--rl-border)',
          }}
          className="flex flex-wrap items-center gap-0.5 rounded-[3px] border p-0.5"
          aria-label="Primary workspace navigation"
        >
          {navBtn('runs', 'Traces', <ClockCounterClockwise size={14} aria-hidden="true" />)}
          {navBtn('tests', 'CI Tests', <Flask size={14} aria-hidden="true" />, testCount)}
          {navBtn('overview', 'Overview', <BookOpen size={14} aria-hidden="true" />)}
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!publicDemo && (
          <button
            type="button"
            onClick={handleCopyBaseUrl}
            title="Copy OpenAI baseURL"
            style={{
              backgroundColor: 'var(--rl-bg)',
              borderColor: 'var(--rl-border)',
              color: 'var(--rl-ink)',
            }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-[3px] border px-3 py-1.5 font-mono text-xs hover:border-[var(--rl-accent)]"
          >
            <span className="text-[var(--rl-muted)]">baseURL:</span>
            <span style={{ color: 'var(--rl-accent)' }} className="font-medium">
              {proxyBaseUrl}
            </span>
            {copied ? (
              <Check size={13} style={{ color: 'var(--rl-ok)' }} aria-hidden="true" />
            ) : (
              <Copy size={13} className="text-[var(--rl-muted)]" aria-hidden="true" />
            )}
          </button>
        )}

        {hasDemoRuns ? (
          <button
            type="button"
            onClick={onClearDemo}
            disabled={demoLoading}
            style={{
              borderColor: 'var(--rl-warn)',
              backgroundColor: 'var(--rl-warn-soft)',
              color: 'var(--rl-warn)',
            }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3 py-1.5 text-xs font-medium hover:bg-[var(--rl-hover)] disabled:opacity-50"
          >
            <Database size={13} aria-hidden="true" />
            <span>{demoLoading ? 'Updating...' : 'Clear Samples'}</span>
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
            className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-3 py-1.5 text-xs font-medium hover:bg-[var(--rl-hover)] disabled:opacity-50"
          >
            <Database size={13} aria-hidden="true" />
            <span>{demoLoading ? 'Loading...' : 'Load Samples'}</span>
          </button>
        )}

        <div
          className="relative"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowHelp(false);
          }}
        >
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-label="Help"
            aria-expanded={showHelp}
            style={{
              borderColor: 'var(--rl-border)',
              backgroundColor: 'var(--rl-elevated)',
              color: 'var(--rl-ink)',
            }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px] border hover:bg-[var(--rl-hover)]"
          >
            <Question size={14} aria-hidden="true" />
          </button>
          {showHelp && (
            <div
              style={{
                borderColor: 'var(--rl-border-strong)',
                backgroundColor: 'var(--rl-elevated)',
                color: 'var(--rl-ink)',
              }}
              className="rl-panel-enter absolute right-0 mt-1.5 w-64 rounded-[4px] border p-3 text-xs"
            >
              <div className="mb-2 font-semibold">Keyboard Shortcuts</div>
              <dl className="space-y-1.5 font-mono text-xs">
                <div className="flex justify-between">
                  <dt className="text-[var(--rl-muted)]">Focus search</dt>
                  <dd
                    style={{ backgroundColor: 'var(--rl-surface)' }}
                    className="rounded-[2px] px-1.5"
                  >
                    /
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--rl-muted)]">Next / Prev step</dt>
                  <dd
                    style={{ backgroundColor: 'var(--rl-surface)' }}
                    className="rounded-[2px] px-1.5"
                  >
                    j / k
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--rl-muted)]">Replay from step</dt>
                  <dd
                    style={{ backgroundColor: 'var(--rl-surface)' }}
                    className="rounded-[2px] px-1.5"
                  >
                    r
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--rl-muted)]">Toggle theme</dt>
                  <dd
                    style={{ backgroundColor: 'var(--rl-surface)' }}
                    className="rounded-[2px] px-1.5"
                  >
                    t
                  </dd>
                </div>
              </dl>
              <div className="mt-2 flex gap-4 border-t border-[var(--rl-border)] pt-1">
                {(['privacy', 'terms'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setShowHelp(false);
                      onTabChange(tab);
                    }}
                    className="min-h-[44px] min-w-[44px] capitalize text-[var(--rl-accent)] underline"
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <a
          href={REPOSITORY_URL}
          aria-label="Replaylab on GitHub"
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px] border border-[var(--rl-border)] bg-[var(--rl-elevated)] text-[var(--rl-ink)] hover:bg-[var(--rl-hover)]"
        >
          <GithubLogo size={15} aria-hidden="true" />
        </a>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'off-white' : 'charcoal'} theme`}
          style={{
            borderColor: 'var(--rl-border)',
            backgroundColor: 'var(--rl-elevated)',
            color: 'var(--rl-ink)',
          }}
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-[3px] border px-3 font-mono text-xs hover:bg-[var(--rl-hover)]"
        >
          {theme === 'dark' ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
          <span className="hidden sm:inline">{theme === 'dark' ? 'Off-White' : 'Charcoal'}</span>
        </button>
      </div>
    </header>
  );
}
