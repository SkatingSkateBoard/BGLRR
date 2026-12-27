'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';

type DutyStatus = 'on_duty' | 'resting';

type Option = {
  id: string;
  label: string;
  // Returns the end time, or null for "until I turn it back on".
  until: () => Date | null;
};

function hoursFromNow(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

// The next 6:00 AM. If it is already past 6:00 AM today, this is tomorrow at 6:00 AM.
function nextSixAm(): Date {
  const d = new Date();
  d.setHours(6, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d;
}

const OPTIONS: Option[] = [
  { id: '1h', label: '1 hour', until: () => hoursFromNow(1) },
  { id: '2h', label: '2 hours', until: () => hoursFromNow(2) },
  { id: '4h', label: '4 hours', until: () => hoursFromNow(4) },
  { id: '8h', label: '8 hours', until: () => hoursFromNow(8) },
  { id: '6am', label: 'Until 6:00 AM', until: () => nextSixAm() },
  { id: 'manual', label: 'Until I turn it back on', until: () => null },
];

function formatDateTime(d: Date) {
  return d.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function DutyStatusCard() {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<DutyStatus>('on_duty');
  const [restingUntil, setRestingUntil] = useState<Date | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError('We could not save your status. Please try again.');
      return;
    }
    setStatus(next);
    setRestingUntil(until);
    setChoosing(false);
    setSelectedId(null);
  };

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
        // The timer ran out while the app was closed. Return to on duty.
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

  // While resting with an end time, return to on duty once that time passes.
  useEffect(() => {
    if (status !== 'resting' || !restingUntil) return;
    const timer = setInterval(() => {
      if (restingUntil.getTime() <= Date.now()) save('on_duty', null);
    }, 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, restingUntil]);

  const selected = OPTIONS.find((o) => o.id === selectedId) ?? null;
  const preview = selected ? selected.until() : null;

  const statusLabel =
    status === 'on_duty'
      ? 'On duty'
      : restingUntil
        ? `Resting until ${formatDateTime(restingUntil)}`
        : 'Resting until you turn it back on';

  return (
    <section className="mb-5 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Duty status</p>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            status === 'on_duty'
              ? 'bg-emerald-50 text-emerald-700'
              : 'bg-amber-50 text-amber-700'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              status === 'on_duty' ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          {status === 'on_duty' ? 'Available' : 'Not available'}
        </span>
      </div>

      <p className="mt-2 font-semibold text-slate-900">{statusLabel}</p>
      <p className="mt-0.5 text-xs text-slate-500">
        {status === 'on_duty'
          ? 'You receive the first alert for every incident.'
          : 'You will not receive the first alert. Repeat alerts for unattended incidents still reach you.'}
      </p>

      {/* On duty: offer the option to set a rest period. */}
      {status === 'on_duty' && !choosing && (
        <button
          type="button"
          disabled={busy || !userId}
          onClick={() => setChoosing(true)}
          className="mt-4 w-full rounded-xl border border-slate-300 py-2.5 text-sm font-bold text-slate-900 disabled:opacity-50"
        >
          Set rest period
        </button>
      )}

      {status === 'on_duty' && choosing && (
        <div className="mt-4">
          <p className="text-sm font-semibold text-slate-900">Choose how long you will be unavailable</p>

          <div role="radiogroup" aria-label="Rest period" className="mt-2 space-y-2">
            {OPTIONS.map((o) => {
              const checked = selectedId === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={busy}
                  onClick={() => setSelectedId(o.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm disabled:opacity-50 ${
                    checked
                      ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                      : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      checked ? 'border-slate-900' : 'border-slate-300'
                    }`}
                  >
                    {checked && <span className="h-2 w-2 rounded-full bg-slate-900" />}
                  </span>
                  {o.label}
                </button>
              );
            })}
          </div>

          {preview && (
            <p className="mt-3 text-xs text-slate-500">
              Unavailable until {formatDateTime(preview)}.
            </p>
          )}
          {selected && !preview && (
            <p className="mt-3 text-xs text-slate-500">
              Unavailable until you turn your status back on.
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setChoosing(false);
                setSelectedId(null);
              }}
              className="rounded-xl border border-slate-300 py-2.5 text-sm font-bold text-slate-900 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !selected}
              onClick={() => selected && save('resting', selected.until())}
              className="rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white disabled:opacity-40"
            >
              {busy ? 'Saving...' : 'Confirm'}
            </button>
          </div>
        </div>
      )}

      {/* Resting: the only action is to return to on duty. */}
      {status === 'resting' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => save('on_duty', null)}
          className="mt-4 w-full rounded-xl bg-slate-900 py-2.5 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? 'Saving...' : 'Return to duty'}
        </button>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </section>
  );
}