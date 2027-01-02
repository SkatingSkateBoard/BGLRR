'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';

export type DialogSide = 'operator' | 'resident' | 'responder';

type ConfirmOptions = {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  detail?: string; // shown in a box, e.g. the notes the user is about to send
};

type DialogState =
  | { kind: 'notice'; title: string; message: string }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      detail: string | null;
      confirmLabel: string;
      cancelLabel: string;
      danger: boolean;
      resolve: (ok: boolean) => void;
    };

// Operator: white card, gray text, indigo and red buttons, like the operator dashboard.
// Resident: rounded light card, near-black primary button, red for danger, like the resident screens.
// Responder: dark slate card, cyan primary button, like the responder screens.
const STYLES = {
  operator: {
    overlay: 'fixed inset-0 z-[10000] flex items-center justify-center bg-gray-900/30 p-4',
    card: 'flex w-96 max-w-full flex-col gap-4 rounded-lg bg-white p-6 shadow-xl',
    title: 'text-base font-bold text-gray-900',
    body: 'text-sm text-gray-600',
    detail: 'max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md bg-gray-50 p-3 text-sm text-gray-800',
    actions: 'flex justify-end gap-2',
    cancel: 'cursor-pointer rounded-md px-4 py-2 text-sm text-gray-600 hover:bg-gray-100',
    primary: 'cursor-pointer rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700',
    danger: 'cursor-pointer rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700',
    solo: '',
  },
  resident: {
    overlay: 'fixed inset-0 z-[10000] flex items-end justify-center bg-black/40 p-4 sm:items-center',
    card: 'flex w-full max-w-sm flex-col gap-4 rounded-[26px] border border-zinc-200 bg-white p-6 text-[#0a0a0a] shadow-2xl',
    title: 'text-lg font-bold text-[#0a0a0a]',
    body: 'text-sm leading-relaxed text-zinc-500',
    detail: 'max-h-40 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-zinc-50 p-3 text-sm text-[#0a0a0a]',
    actions: 'grid grid-cols-2 gap-2',
    cancel: 'rounded-2xl bg-zinc-100 py-3 text-sm font-bold text-zinc-600',
    primary: 'rounded-2xl bg-[#111] py-3 text-sm font-bold text-white hover:bg-black',
    danger: 'rounded-2xl bg-[#b52626] py-3 text-sm font-bold text-white hover:bg-[#9c1f1f]',
    solo: 'col-span-2',
  },
  responder: {
    overlay: 'fixed inset-0 z-[10000] flex items-end justify-center bg-slate-950/70 p-4 backdrop-blur-sm sm:items-center',
    card: 'flex w-full max-w-sm flex-col gap-4 rounded-3xl border border-slate-800 bg-slate-900 p-6 text-white shadow-2xl',
    title: 'text-lg font-bold text-white',
    body: 'text-sm leading-relaxed text-slate-400',
    detail: 'max-h-40 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-slate-950 p-3 text-sm text-slate-200',
    actions: 'grid grid-cols-2 gap-2',
    cancel: 'rounded-2xl border border-slate-700 py-3 text-sm font-bold text-slate-200',
    primary: 'rounded-2xl bg-cyan-400 py-3 text-sm font-bold text-slate-950 hover:bg-cyan-300',
    danger: 'rounded-2xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-500',
    solo: 'col-span-2',
  },
} as const;

/**
 * Replaces window.alert and window.confirm with a styled dialog.
 * - notify(message): shows a message with an OK button.
 * - await confirm(message, options): resolves true or false.
 * Render `dialog` once inside the component's root element.
 */
export function useAppDialog(side: DialogSide) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const s = STYLES[side];

  const notify = useCallback((message: string, title = 'Notice') => {
    setDialog({ kind: 'notice', title, message });
  }, []);

  const confirm = useCallback(
    (message: string, options: ConfirmOptions = {}) =>
      new Promise<boolean>((resolve) => {
        setDialog({
          kind: 'confirm',
          title: options.title ?? 'Are you sure?',
          message,
          detail: options.detail ?? null,
          confirmLabel: options.confirmLabel ?? 'Confirm',
          cancelLabel: options.cancelLabel ?? 'Cancel',
          danger: options.danger ?? false,
          resolve,
        });
      }),
    []
  );

  const close = useCallback((ok: boolean) => {
    setDialog((current) => {
      if (current?.kind === 'confirm') current.resolve(ok);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialog, close]);

  const element: ReactNode = dialog ? (
    <div role="presentation" onClick={() => close(false)} className={s.overlay}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={s.card}
      >
        <p className={s.title}>{dialog.title}</p>
        <p className={s.body}>{dialog.message}</p>
        {dialog.kind === 'confirm' && dialog.detail && (
          <div className={s.detail}>{dialog.detail}</div>
        )}
        <div className={s.actions}>
          {dialog.kind === 'confirm' && (
            <button type="button" onClick={() => close(false)} className={s.cancel}>
              {dialog.cancelLabel}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => close(true)}
            className={`${
              dialog.kind === 'confirm' && dialog.danger ? s.danger : s.primary
            } ${dialog.kind === 'notice' ? s.solo : ''}`}
          >
            {dialog.kind === 'confirm' ? dialog.confirmLabel : 'OK'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirm, notify, dialog: element };
}