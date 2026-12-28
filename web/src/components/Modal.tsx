import React, { useLayoutEffect, useRef } from 'react';

interface ModalProps {
  labelledBy: string;
  describedBy?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Uses the browser's own modal dialog: it keeps keyboard focus inside, hides the page behind
 * it from screen readers, closes on Escape, and returns focus to the button that opened it.
 */
export function Modal({ labelledBy, describedBy, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement | null>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(e) => {
        // React decides when the dialog goes away, so a busy dialog can stay open.
        e.preventDefault();
        onClose();
      }}
      className="rl-dialog m-0 h-full max-h-none w-full max-w-none items-center justify-center bg-transparent p-3 open:flex sm:p-6"
    >
      {children}
    </dialog>
  );
}
