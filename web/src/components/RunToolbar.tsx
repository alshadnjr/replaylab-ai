import React, { useRef } from 'react';
import { ArrowsClockwise, Kanban, List, Table, UploadSimple } from '@phosphor-icons/react';
import { MAX_REPLAYLAB_BUNDLE_BYTES } from '@replaylab-ai/shared';

export type RunsView = 'list' | 'table' | 'board';

const VIEWS = [
  { id: 'list', label: 'List', Icon: List },
  { id: 'table', label: 'Table', Icon: Table },
  { id: 'board', label: 'Board', Icon: Kanban },
] as const;

interface RunToolbarProps {
  view: RunsView;
  onViewChange: (view: RunsView) => void;
  publicDemo: boolean;
  onRefresh: () => void;
  onImportBundle: (payload: unknown) => Promise<void>;
  onImportError: (message: string) => void;
}

export function RunToolbar({
  view,
  onViewChange,
  publicDemo,
  onRefresh,
  onImportBundle,
  onImportError,
}: RunToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_REPLAYLAB_BUNDLE_BYTES) {
      onImportError(
        `Bundle "${file.name}" exceeds ${Math.round(MAX_REPLAYLAB_BUNDLE_BYTES / (1024 * 1024))} MB limit.`
      );
      return;
    }
    try {
      await onImportBundle(JSON.parse(await file.text()) as unknown);
    } catch (err) {
      onImportError(err instanceof Error ? err.message : 'Invalid .replaylab-bundle.json file');
    }
  };

  return (
    <div className="flex items-center justify-between gap-2">
      <div role="group" aria-label="View runs as" className="flex rounded-ctl bg-[var(--rl-hover)] p-0.5">
        {VIEWS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => onViewChange(id)}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-[8px] px-3 text-xs font-medium ${
              view === id
                ? 'bg-[var(--rl-elevated)] text-[var(--rl-ink)]'
                : 'text-[var(--rl-muted)] hover:text-[var(--rl-ink)]'
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <div className="flex">
        <input
          ref={fileInputRef}
          id="run-bundle-import"
          name="runBundleImport"
          type="file"
          accept=".json,.replaylab-bundle.json,application/json"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
          aria-label="Choose .replaylab-bundle.json file to import"
        />
        {!publicDemo && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Import a run"
            title="Import a run"
            className="btn btn-quiet px-0"
          >
            <UploadSimple size={16} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh runs"
          title="Refresh"
          className="btn btn-quiet px-0"
        >
          <ArrowsClockwise size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
