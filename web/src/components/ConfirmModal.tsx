import React from 'react';
import { Warning, X } from '@phosphor-icons/react';
import { Modal } from './Modal';

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal labelledBy="confirm-modal-title" describedBy="confirm-modal-desc" onClose={onCancel}>
      <div
        style={{
          borderColor: 'var(--rl-border-strong)',
          backgroundColor: 'var(--rl-elevated)',
          color: 'var(--rl-ink)',
        }}
        className="rl-panel-enter w-full max-w-md rounded-[4px] border"
      >
        <div
          style={{ borderColor: 'var(--rl-border)' }}
          className="flex items-center justify-between border-b px-4 py-2.5"
        >
          <div className="flex items-center gap-2">
            <Warning size={16} style={{ color: 'var(--rl-err)' }} aria-hidden="true" />
            <h2 id="confirm-modal-title" className="text-sm font-semibold">
              {title}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            style={{ color: 'var(--rl-muted)' }}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[3px]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p id="confirm-modal-desc" style={{ color: 'var(--rl-muted)' }} className="p-4 text-xs leading-relaxed">
          {message}
        </p>

        <div
          style={{ borderColor: 'var(--rl-border)' }}
          className="flex items-center justify-end gap-2 border-t px-4 py-3"
        >
          <button
            type="button"
            data-autofocus
            disabled={busy}
            onClick={onCancel}
            style={{
              borderColor: 'var(--rl-border-strong)',
              backgroundColor: 'var(--rl-surface)',
              color: 'var(--rl-ink)',
            }}
            className="min-h-[44px] whitespace-nowrap rounded-[3px] border px-4 py-2 text-xs font-medium"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            style={{
              borderColor: 'var(--rl-err)',
              backgroundColor: 'var(--rl-err)',
              color: 'var(--rl-accent-ink)',
            }}
            className="min-h-[44px] whitespace-nowrap rounded-[3px] border px-4 py-2 text-xs font-medium disabled:opacity-50"
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
