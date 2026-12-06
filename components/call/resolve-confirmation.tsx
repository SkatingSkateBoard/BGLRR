'use client';

import { useRef, useState } from 'react';

type Props = {
  notes: string;
  onConfirm: (notes: string, photo: File | null) => Promise<{ success: boolean; error?: string }>;
  onCancel: () => void;
};

export default function ResolveConfirm({ notes, onConfirm, onCancel }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.files?.[0];
    if (!raw) return;
    try {
      setPhoto(raw);
      setPreview(URL.createObjectURL(raw));
      setError(null);
    } catch {
      setError('Could not process that photo. Try again.');
    }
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

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 p-4">
      <div className="w-full rounded-2xl bg-white p-5 text-slate-900">
        <h2 className="text-lg font-bold">Mark this emergency as resolved?</h2>
        <p className="mt-1 text-sm text-slate-600">
          The resident's call will end. You can add a photo of the cleared scene first.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onPick}
        />

        {preview ? (
          <img src={preview} alt="Resolved scene" className="mt-4 w-full rounded-xl" />
        ) : null}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="mt-4 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold"
        >
          {photo ? 'Retake photo' : 'Take photo (optional)'}
        </button>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold"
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
    </div>
  );
}