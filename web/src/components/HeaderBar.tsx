import React, { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  FlaskConical,
  HelpCircle,
  History,
  Moon,
  Sun,
} from 'lucide-react';

interface HeaderBarProps {
  activeTab: 'runs' | 'tests';
  onTabChange: (tab: 'runs' | 'tests') => void;
  testCount: number;
  hasDemoRuns: boolean;
  demoLoading: boolean;
  onLoadDemo: () => void;
  onClearDemo: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  proxyBaseUrl: string;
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

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-[#10131A]">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-teal-500/40 bg-teal-500/10 text-teal-600 dark:text-teal-400">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l3 2" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Rewind
              </span>
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                LOCALHOST ONLY
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              Time-travel debugger &amp; regression harness for AI agents
            </p>
          </div>
        </div>

        <nav
          className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-[#0B0D11]"
          aria-label="Primary workspace views"
        >
          <button
            type="button"
            onClick={() => onTabChange('runs')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              activeTab === 'runs'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#191E29] dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <History size={14} aria-hidden="true" />
            <span>Traces</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('tests')}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              activeTab === 'tests'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#191E29] dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <FlaskConical size={14} aria-hidden="true" />
            <span>Regression Tests</span>
            <span className="rounded bg-slate-200 px-1.5 py-0.2 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {testCount}
            </span>
          </button>
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCopyBaseUrl}
          title="Copy OpenAI baseURL"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 transition-colors hover:border-teal-500/60 dark:border-slate-800 dark:bg-[#0B0D11] dark:text-slate-300"
        >
          <span className="text-slate-400 dark:text-slate-500">baseURL:</span>
          <span className="font-medium text-teal-700 dark:text-teal-400">{proxyBaseUrl}</span>
          {copied ? (
            <Check size={13} className="text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy size={13} className="text-slate-400" aria-hidden="true" />
          )}
        </button>

        {hasDemoRuns ? (
          <button
            type="button"
            onClick={onClearDemo}
            disabled={demoLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80"
          >
            <Database size={13} aria-hidden="true" />
            <span>{demoLoading ? 'Updating...' : 'Clear Samples'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onLoadDemo}
            disabled={demoLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-800 transition-colors hover:bg-teal-100 disabled:opacity-50 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:hover:bg-teal-950/80"
          >
            <Database size={13} aria-hidden="true" />
            <span>{demoLoading ? 'Loading...' : 'Load Sample Failures'}</span>
          </button>
        )}

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-label="Keyboard shortcuts"
            aria-expanded={showHelp}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#161B24] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <HelpCircle size={15} />
          </button>
          {showHelp && (
            <div className="absolute right-0 mt-2 w-64 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-slate-700 dark:bg-[#161B24]">
              <div className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                Keyboard Shortcuts
              </div>
              <dl className="space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Focus search</dt>
                  <dd className="rounded bg-slate-100 px-1.5 dark:bg-slate-800">/</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Next / Prev step</dt>
                  <dd className="rounded bg-slate-100 px-1.5 dark:bg-slate-800">j / k</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Replay from step</dt>
                  <dd className="rounded bg-slate-100 px-1.5 dark:bg-slate-800">r</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Toggle dark / light</dt>
                  <dd className="rounded bg-slate-100 px-1.5 dark:bg-slate-800">t</dd>
                </div>
              </dl>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#161B24] dark:text-slate-300 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
    </header>
  );
}
