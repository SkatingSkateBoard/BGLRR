'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';

type Props = {
  notes: string;
  onConfirm: (notes: string, photo: File | null) => Promise<{ success: boolean; error?: string }>;
  onCancel: () => void;
};

export default function ResolveConfirm({ notes, onConfirm, onCancel }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [mounted, setMounted] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Portals need the DOM, so render only after mount.
  useEffect(() => {
    setMounted(true);
  }, []);

  // Stop the page behind the sheet from scrolling.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Free the preview URL when it changes or the sheet closes.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.files?.[0];
    e.target.value = ''; // lets the same file be picked again
    if (!raw) return;
    setPhoto(raw);
    setPreview(URL.createObjectURL(raw));
    setError(null);
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const res = await onConfirm(notes, photo);
    if (!res.success) {
      setError(res.error ?? 'Could not resolve. Try again.');
      setBusy(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/60">
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl bg-white text-slate-900 shadow-2xl">
        <div className="overflow-y-auto p-5">
          <h2 className="text-lg font-bold">Mark this emergency as resolved?</h2>
          <p className="mt-1 text-sm text-slate-600">
            The resident&apos;s call will end. You can add a photo of the cleared scene first.
          </p>

          <div className="mt-4 rounded-xl bg-slate-50 p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Your notes</p>
            {notes.trim() ? (
              <p className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-slate-800">
                {notes}
              </p>
            ) : (
              <p className="mt-1 text-sm font-semibold text-amber-700">
                No notes written. Are you sure you want to resolve without notes?
              </p>
            )}
          </div>

          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            className="hidden"
            onChange={onPick}
          />

          {preview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt="Resolved scene"
              className="mt-4 max-h-56 w-full rounded-xl bg-slate-100 object-contain"
            />
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-60"
          >
            {photo ? 'Retake photo' : 'Take photo (optional)'}
          </button>

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex gap-3 border-t border-slate-200 p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="flex-1 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy ? 'Resolving…' : 'Confirm resolve'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}