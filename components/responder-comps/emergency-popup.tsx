'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';

type PopupAlert = {
  id: string;
  category: string | null;
  description: string | null;
  receivedAt: Date;
};

type EmergencyRow = {
  id: string;
  status: string;
  category: string | null;
  resident_description: string | null;
  standby_notified_at: string | null;
};

type OldRow = {
  id?: string;
  status?: string;
  standby_notified_at?: string | null;
};

// In-app pop-up for responders. Shows over the dashboard the moment an alert goes on standby,
// re-opens each time the escalation re-alerts, and closes when someone claims or resolves it.
export default function EmergencyPopup() {
  const [alert, setAlert] = useState<PopupAlert | null>(null);

  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel('responder-popup')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_req' },
        (payload) => {
          const row = payload.new as Partial<EmergencyRow>;
          const old = (payload.old ?? {}) as OldRow;
          const id = row.id;
          const status = row.status;
          if (!id || !status) return;

          setAlert((current) => {
            if (status !== 'on-standby') {
              // Claimed, resolved or cancelled: close only if it is the alert on screen.
              return current?.id === id ? null : current;
            }

            const becameStandby = old.status !== 'on-standby';
            const repeated = !becameStandby && old.standby_notified_at !== row.standby_notified_at;
            if (becameStandby || repeated) {
              return {
                id,
                category: row.category ?? null,
                description: row.resident_description ?? null,
                receivedAt: new Date(),
              };
            }
            return current;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  if (!alert) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="emergency-popup-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-6"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-slate-900 shadow-2xl">
        <h2 id="emergency-popup-title" className="text-xl font-extrabold">
          Emergency alert
        </h2>
        {alert.category && (
          <p className="mt-3 text-sm font-bold uppercase tracking-wide text-red-700">{alert.category}</p>
        )}
        {alert.description && <p className="mt-2 text-base text-slate-700">{alert.description}</p>}
        <p className="mt-3 text-xs text-slate-500">
          Received: {alert.receivedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </p>
        <button
          type="button"
          onClick={() => setAlert(null)}
          className="mt-5 h-12 w-full rounded-xl bg-red-700 text-base font-bold text-white"
        >
          OK
        </button>
      </div>
    </div>
  );
}