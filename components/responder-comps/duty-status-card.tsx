'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';

type DutyStatus = 'on_duty' | 'resting';

function next6am() {
  const d = new Date();
  d.setHours(6, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d;
}

// `until` returns null for "until I turn it back on".
const PILLS: { label: string; until: () => Date | null }[] = [
  { label: 'For 4 hours', until: () => new Date(Date.now() + 4 * 60 * 60 * 1000) },
  { label: 'Until 6:00 AM', until: () => next6am() },
  { label: 'Until I turn it back on', until: () => null },
];

export default function DutyStatusCard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<DutyStatus>('on_duty');
  const [restingUntil, setRestingUntil] = useState<Date | null>(null);
  const [showPills, setShowPills] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the saved status when the card opens.
  useEffect(() => {
    const supabase = createClient();
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const { data } = await supabase
        .from('tbl_responder')
        .select('duty_status, resting_until')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!data) return;

      const until = data.resting_until ? new Date(data.resting_until) : null;
      const expired = until !== null && until.getTime() <= Date.now();

      if (data.duty_status === 'resting' && expired) {
        // The timer ran out while the phone was away: switch back to on duty.
        await supabase
          .from('tbl_responder')
          .update({ duty_status: 'on_duty', resting_until: null })
          .eq('user_id', user.id);
      } else if (data.duty_status === 'resting') {
        setStatus('resting');
        setRestingUntil(until);
      }
    })();
  }, []);

  // While resting with a timer, check every 30 seconds whether it has run out.
  useEffect(() => {
    if (status !== 'resting' || !restingUntil) return;
    const timer = setInterval(() => {
      if (restingUntil.getTime() <= Date.now()) save('on_duty', null);
    }, 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, restingUntil]);

  const save = async (next: DutyStatus, until: Date | null) => {
    if (!userId) return;
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error: err } = await supabase
      .from('tbl_responder')
      .update({
        duty_status: next,
        resting_until: until ? until.toISOString() : null,
      })
      .eq('user_id', userId);

    setBusy(false);
    if (err) {
      setError('Could not save your status. Try again.');
      return;
    }
    setStatus(next);
    setRestingUntil(until);
    setShowPills(false);
  };

  const label =
    status === 'on_duty'
      ? 'On duty'
      : restingUntil
        ? `Resting until ${restingUntil.toLocaleString('en-PH', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}`
        : 'Resting until you turn it back on';

  return (
    <section className="mb-5 rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Duty status</p>
      <p className="mt-1 font-semibold text-slate-900">{label}</p>
      <p className="mt-0.5 text-xs text-slate-500">
        {status === 'on_duty'
          ? 'You get the full alarm for every incident.'
          : "You won't be alerted while you're resting."}
      </p>

      {status === 'on_duty' ? (
        <button
          type="button"
          disabled={busy || !userId}
          onClick={() => setShowPills((s) => !s)}
          className="mt-3 w-full rounded-xl border border-slate-300 py-2.5 text-sm font-bold text-slate-900 disabled:opacity-50"
        >
          Go resting
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => save('on_duty', null)}
          className="mt-3 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white disabled:opacity-50"
        >
          Back on duty
        </button>
      )}

      {showPills && status === 'on_duty' && (
        <div className="mt-3 flex flex-wrap gap-2">
          {PILLS.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={busy}
              onClick={() => save('resting', p.until())}
              className="rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-900 disabled:opacity-50"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </section>
  );
}