'use client';

import { useEffect, useState } from 'react';
import ResolveConfirm from '@/components/call/resolve-confirmation';

type Result = { success: true } | { success: false; error: string };

type Props = {
  emergencyId: number;
  onResolve: (notes: string, photo: File | null) => Promise<Result>;
};

export default function NotesPanel({ emergencyId, onResolve }: Props) {
  const storageKey = `responder-notes-${emergencyId}`;

  const [draft, setDraft] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  // Restore the draft after a reload or app reset.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey) ?? '';
      setDraft(stored);
      if (stored) setSavedAt(Date.now());
    } catch {
      // Storage can be blocked. Notes still work in memory.
    }
    setLoaded(true);
  }, [storageKey]);

  // Write every change to this device immediately.
  const handleChange = (value: string) => {
    setDraft(value);
    try {
      localStorage.setItem(storageKey, value);
      setSavedAt(Date.now());
    } catch {
      setSavedAt(null);
    }
  };

  // ResolveConfirm shows any error inline and stays open on failure,
  // so the draft is kept either way.
  const handleConfirm = async (notes: string, photo: File | null) => {
    const res = await onResolve(notes, photo);
    if (res.success) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // Nothing to do if storage is unavailable.
      }
    }
    return res;
  };

  const savedLabel = savedAt
    ? `Saved on this device at ${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : 'Not saved on this device yet';

  return (
    <div className="rounded-[26px] border border-zinc-200 bg-zinc-50 p-4 text-left text-[#0a0a0a]">
      <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
        <span className="font-bold uppercase tracking-wider">Notes</span>
        <span>{savedLabel}</span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        disabled={!loaded}
        rows={6}
        placeholder="What you saw, who you spoke to, actions taken…"
        className="w-full rounded-2xl border border-zinc-200 bg-white p-3 text-sm text-[#0a0a0a] placeholder:text-zinc-400 outline-none focus:border-[#14a186] disabled:opacity-60"
      />

      <button
        type="button"
        onClick={() => setShowConfirm(true)}
        disabled={!loaded}
        className="mt-3 w-full rounded-2xl bg-[#111] px-4 py-3 text-sm font-bold text-white hover:bg-black disabled:opacity-60"
      >
        Mark as resolved
      </button>

      <p className="mt-2 text-[11px] text-zinc-500">
        Drafts stay on this device. Notes are saved to the record only when you mark the emergency as resolved.
      </p>

      {showConfirm && (
        <ResolveConfirm
          notes={draft}
          onConfirm={handleConfirm}
          onCancel={() => setShowConfirm(false)}
        />
      )}
    </div>
  );
}