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
    <div className="rounded-2xl border border-[#1b2b42] bg-linear-to-b from-[#405570] to-[#25364d] p-4 text-left shadow-[0_7px_16px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.2),inset_0_-2px_0_rgba(0,0,0,0.2)]">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-300">
        <span className="font-bold uppercase tracking-wider text-white">Notes</span>
        <span>{savedLabel}</span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        disabled={!loaded}
        rows={4}
        placeholder="What you saw, who you spoke to, actions taken…"
        className="min-h-32 w-full resize-y rounded-xl border border-[#101b2c] bg-[#192638] p-3 text-base leading-relaxed text-white shadow-[inset_0_3px_7px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(0,0,0,0.35)] placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400/40 disabled:opacity-60 sm:text-sm"
      />

      <button
        type="button"
        onClick={() => setShowConfirm(true)}
        disabled={!loaded}
        className="mt-3 min-h-12 w-full rounded-xl border border-[#0b704d] bg-linear-to-b from-[#45c991] to-[#08734f] px-4 py-3 text-sm font-bold text-white shadow-[0_5px_10px_rgba(8,115,79,0.3),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(0,0,0,0.16)] transition duration-100 active:translate-y-0.5 active:shadow-[0_2px_4px_rgba(8,115,79,0.26),inset_0_2px_5px_rgba(0,50,35,0.38)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        Mark as resolved
      </button>

      <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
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