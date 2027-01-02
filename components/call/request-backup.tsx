'use client';

import { useState } from 'react';
import { requestBackup } from '@/app/actions/backup-request';
import { useAppDialog } from '@/components/shared/app-dialog';

const MAX_NOTE = 280;

export default function RequestBackup({ emergencyId }: { emergencyId: number }) {
  const { confirm, dialog } = useAppDialog('responder');
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const trimmed = note.trim();

  const submit = async () => {
    if (!trimmed || busy) return;

    const ok = await confirm(
      'Send this backup request to every responder? They will be alerted until someone joins.',
      {
        title: 'Request backup?',
        confirmLabel: 'Send request',
        detail: trimmed,
      },
    );
    if (!ok) return;

    setBusy(true);
    setError(null);
    const res = await requestBackup(emergencyId, trimmed);
    setBusy(false);
    if (res.success) {
      setSent(true);
      setOpen(false);
    } else {
      setError(res.error);
    }
  };

  return (
    <>
      {dialog}
      {sent ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-center text-sm font-bold text-amber-800">
          Backup requested. Re-alerting responders until someone joins.
        </p>
      ) : !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full rounded-2xl border border-amber-300 bg-amber-50 py-3.5 text-sm font-bold text-amber-800"
        >
          Request backup
        </button>
      ) : (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-4">
          <label className="text-xs font-bold uppercase text-amber-900">What do you need backup for?</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE))}
            rows={3}
            placeholder="e.g. Second unit needed, two people trapped"
            className="w-full rounded-xl border border-amber-200 bg-white p-3 text-sm"
          />
          <div className="flex items-center justify-between text-xs text-amber-900">
            <span>
              {trimmed.length}/{MAX_NOTE}
            </span>
            {error && <span className="text-red-700">{error}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl border border-amber-300 bg-white py-2.5 text-sm font-bold text-amber-900"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!trimmed || busy}
              className="rounded-xl bg-amber-600 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? 'Sending…' : 'Send request'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}