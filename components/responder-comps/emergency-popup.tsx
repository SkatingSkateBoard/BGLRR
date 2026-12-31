'use client';

import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { createClient } from '@/utils/supabase/client';
import { savePushSubscription } from '@/app/actions/notify';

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
// It also asks once, on load, for the microphone and (on the web) notifications.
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

  return (
    <>
      <FirstOpenPermissions />

      {alert && (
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
      )}
    </>
  );
}

// Asks once per page load for the microphone, and for notifications on the web.
// Each one is only asked while it is still undecided. In the app, notifications are asked by NativePush.
function FirstOpenPermissions() {
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    askMicrophone();
    if (!Capacitor.isNativePlatform()) askNotifications();
  }, []);

  return null;
}

async function askMicrophone() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) return;
    const status = await navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .catch(() => null);
    if (status && status.state !== 'prompt') return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    // Denied or no microphone. The settings screen shows the current state.
  }
}

async function askNotifications() {
  try {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
    if (Notification.permission !== 'default') return;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) return;

    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      }));

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

    await savePushSubscription({
      userId: null,
      role: 'responder',
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    });
  } catch {
    // The settings screen can retry.
  }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}