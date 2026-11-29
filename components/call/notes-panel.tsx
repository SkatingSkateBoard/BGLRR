'use client';

import { useEffect, useRef, useState } from 'react';

type Result = { success: true } | { success: false; error: string };

type Props = {
  emergencyId: number;
  onResolve: (notes: string) => Promise<Result>;
};

const SAVE_DELAY_MS = 500;

export default function NotesPanel({ emergencyId, onResolve }: Props) {
  const storageKey = `responder-notes-${emergencyId}`;

  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore the draft after a reload or app reset.
  useEffect(() => {
    try {
      setDraft(localStorage.getItem(storageKey) ?? '');
    } catch {
      // Storage can be blocked (private mode, disabled site data). Notes still work in memory.
    }
    setLoaded(true);
  }, [storageKey]);

  // Autosave to this device, debounced so every keystroke doesn't write.
  useEffect(() => {
    if (!loaded) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, draft);
        setSavedAt(Date.now());
      } catch {
        setSavedAt(null);
      }
    }, SAVE_DELAY_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, loaded, storageKey]);

  const handleResolve = async () => {
    if (!window.confirm('Mark this emergency as resolved? The notes will be saved to the record.')) return;

    setResolving(true);
    setError(null);
    const res = await onResolve(draft);
    setResolving(false);

    if (!res.success) {
      // Keep the draft on failure so nothing is lost.
      setError(res.error);
      return;
    }

    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Nothing to do if storage is unavailable.
    }
  };

  const savedLabel = savedAt
    ? `Saved on this device at ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : 'Not saved on this device yet';

  return (
    <div className="rounded-2xl bg-slate-800 p-4 text-left">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span className="font-bold uppercase tracking-wider">Notes</span>
        <span>{savedLabel}</span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        disabled={resolving || !loaded}
        rows={6}
        placeholder="What you saw, who you spoke to, actions taken…"
        className="w-full rounded-xl bg-slate-900 p-3 text-sm text-white placeholder:text-slate-500 outline-none disabled:opacity-60"
      />

      {error && <p className="mt-2 text-xs text-red-300">{error}</p>}

      <button
        onClick={handleResolve}
        disabled={resolving || !loaded}
        className="mt-3 w-full rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        {resolving ? 'Resolving…' : 'Mark as resolved'}
      </button>

      <p className="mt-2 text-[11px] text-slate-500">
        Drafts stay on this device. Notes are saved to the record only when you mark the emergency as resolved.
      </p>
    </div>
  );
}