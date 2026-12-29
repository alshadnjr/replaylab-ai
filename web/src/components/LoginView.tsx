import React, { useState } from 'react';
import { replaylabApi } from '../api';
import { Logo } from './Logo';

export function LoginView({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await replaylabApi.login(token);
      onLoggedIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-sm space-y-4 rounded-panel border border-[var(--rl-border-strong)] bg-[var(--rl-elevated)] p-5"
      >
        <h1 className="flex items-center gap-2 text-base font-semibold">
          <Logo />
          Replaylab is protected
        </h1>
        <label htmlFor="access-token" className="block text-xs text-[var(--rl-muted)]">
          Access token
          <input
            id="access-token"
            type="password"
            autoFocus
            required
            autoComplete="current-password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-describedby="access-token-help"
            className="mt-1 min-h-[44px] w-full rounded-ctl border border-[var(--rl-border-strong)] bg-[var(--rl-bg)] px-3 font-mono text-sm text-[var(--rl-ink)]"
          />
        </label>
        <p id="access-token-help" className="text-xs text-[var(--rl-muted)]">
          This is the REPLAYLAB_ACCESS_TOKEN value set where the server runs.
        </p>
        {error && (
          <p role="alert" className="text-xs text-[var(--rl-err)]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] w-full rounded-ctl bg-[var(--rl-cta)] px-4 text-xs font-medium text-[var(--rl-cta-ink)]"
        >
          {busy ? 'Checking...' : 'Open Replaylab'}
        </button>
      </form>
    </main>
  );
}
