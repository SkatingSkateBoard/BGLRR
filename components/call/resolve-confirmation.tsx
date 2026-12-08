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
      <div className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-3xl border border-white/80 bg-linear-to-b from-white to-[#e3eaf3] text-slate-900 shadow-[0_-8px_28px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.95)]">
        <div className="overflow-y-auto p-5">
          <h2 className="text-lg font-bold">Mark this emergency as resolved?</h2>
          <p className="mt-1 text-sm text-slate-600">
            The resident&apos;s call will end. You can add a photo of the cleared scene first.
          </p>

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
              className="mt-4 max-h-56 w-full rounded-xl border border-slate-300 bg-slate-200 object-contain shadow-[inset_0_2px_5px_rgba(15,23,42,0.15)]"
            />
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="mt-4 min-h-12 w-full rounded-xl border border-[#b7c3d1] bg-linear-to-b from-white to-[#d9e2ec] px-4 py-3 text-sm font-bold text-slate-700 shadow-[0_4px_8px_rgba(37,52,73,0.18),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(54,73,98,0.14)] transition duration-100 active:translate-y-0.5 active:shadow-[0_1px_3px_rgba(37,52,73,0.16),inset_0_2px_4px_rgba(54,73,98,0.2)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {photo ? 'Retake photo' : 'Take photo (optional)'}
          </button>

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex gap-3 border-t border-[#bcc8d6] bg-linear-to-b from-[#f3f6fa] to-[#d7e0eb] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-12 flex-1 rounded-xl border border-[#b7c3d1] bg-linear-to-b from-white to-[#d9e2ec] px-4 py-3 text-sm font-bold text-slate-700 shadow-[0_4px_8px_rgba(37,52,73,0.18),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(54,73,98,0.14)] transition duration-100 active:translate-y-0.5 active:shadow-[0_1px_3px_rgba(37,52,73,0.16),inset_0_2px_4px_rgba(54,73,98,0.2)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={busy}
            className="min-h-12 flex-1 rounded-xl border border-[#0b704d] bg-linear-to-b from-[#45c991] to-[#08734f] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_10px_rgba(8,115,79,0.3),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(0,0,0,0.16)] transition duration-100 active:translate-y-0.5 active:shadow-[0_2px_4px_rgba(8,115,79,0.26),inset_0_2px_5px_rgba(0,50,35,0.38)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Resolving…' : 'Confirm resolve'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}