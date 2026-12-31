'use client';

// Responder settings sheet: alerts, alarm sounds, location, microphone, log out.
// Works in the Android app (native permissions and FCM) and in the browser (web push).

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { logout } from '@/app/actions/auth';
import { savePushSubscription } from '@/app/actions/notify';
import { getDeviceToken } from '@/lib/native-push-token';
import { stopNativeGps } from '@/lib/native-gps';
import { AlarmChannels } from '@/lib/native-alarm-channels';
import { readLocationAndMic, geoFailure, mediaFailure, type Perm } from '@/lib/native-permissions';
import AlarmSettings from '@/components/responder-comps/alarm-settings';
import DutyStatusCard from '@/components/responder-comps/duty-status-card';
import FullScreenAlertRow from '@/components/responder-comps/full-screen-row';
import RingerSettingRow from '@/components/responder-comps/ringer-setting-row';
type Message = { tone: 'ok' | 'bad'; text: string };

type Props = {
  open: boolean;
  onClose: () => void;
};

// Saved on this device. The dashboard reads the same key before it sounds the alarm.
export const SOUND_KEY = 'bglrr-responder-sound';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function blockedSteps(native: boolean, label: string): string[] {
  return native
    ? [
        'Long-press the BGLRR app icon.',
        'Tap App info, then Permissions.',
        `Turn on ${label}.`,
      ]
    : [
        'Click the lock icon in the address bar.',
        'Open Site settings.',
        `Set ${label} to Allow, then reload the page.`,
      ];
}

function PermBadge({ state }: { state: Perm }) {
  const map: Record<Perm, { label: string; cls: string }> = {
    granted: { label: 'On', cls: 'bg-emerald-50 text-emerald-700' },
    denied: { label: 'Blocked', cls: 'bg-red-50 text-red-600' },
    prompt: { label: 'Turn on', cls: 'bg-blue-50 text-blue-700' },
    unsupported: { label: 'Not supported', cls: 'bg-amber-50 text-amber-700' },
  };
  const { label, cls } = map[state];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{label}</span>;
}

function SettingRow({
  title,
  subtitle,
  badge,
  onClick,
  disabled,
  first,
}: {
  title: string;
  subtitle: string;
  badge?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  first?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      className={`flex w-full items-center justify-between gap-3 px-4 py-4 text-left disabled:opacity-50 ${
        first ? '' : 'border-t border-slate-200'
      }`}
    >
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-500">{subtitle}</span>
      </span>
      {badge ?? <span className="text-slate-400">›</span>}
    </button>
  );
}

export default function ResponderSettings({ open, onClose }: Props) {
  const [native, setNative] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [notif, setNotif] = useState<Perm>('prompt');
  const [loc, setLoc] = useState<Perm>('prompt');
  const [locServices, setLocServices] = useState(true);
  const [mic, setMic] = useState<Perm>('prompt');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [steps, setSteps] = useState<string[] | null>(null);

  useEffect(() => {
    setNative(Capacitor.isNativePlatform());
    setSoundOn(localStorage.getItem(SOUND_KEY) !== 'off');
  }, []);

  const toggleSound = () => {
    const next = !soundOn;
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off');
    setSoundOn(next);
  };

  // Reads the current permissions. Runs when the sheet opens and again when the phone comes back
  // from the settings screen, so the badges are never stale.
  const refreshPermissions = useCallback(async () => {
    const rw = await readLocationAndMic();
    setLoc(rw.location);
    setMic(rw.microphone);
    setLocServices(rw.locationServices);

    if (Capacitor.isNativePlatform()) {
      const r = await PushNotifications.checkPermissions().catch(() => null);
      setNotif(r?.receive === 'granted' ? 'granted' : r?.receive === 'denied' ? 'denied' : 'prompt');
    } else if ('Notification' in window) {
      const p = Notification.permission;
      setNotif(p === 'default' ? 'prompt' : (p as Perm));
    } else {
      setNotif('unsupported');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    refreshPermissions();
    const onReturn = () => {
      if (document.visibilityState === 'visible') refreshPermissions();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [open, refreshPermissions]);

  // Always try the real prompt first. Settings open (APK) or steps show (browser) only when refused.
  const turnOnNotifications = async () => {
    setBusy(true);
    setMessage(null);
    setSteps(null);
    try {
      if (native) {
        const { receive } = await PushNotifications.requestPermissions();
        if (receive !== 'granted') {
          setNotif('denied');
          setMessage({
            tone: 'bad',
            text: 'Notifications are off, so emergency alerts may not reach you. Turn them on in the screen that opened.',
          });
          AlarmChannels.openAppSettings().catch(() => setSteps(blockedSteps(true, 'Notifications')));
          return;
        }
        setNotif('granted');
        await PushNotifications.register();
        setMessage({ tone: 'ok', text: 'Notifications are on for this phone.' });
        return;
      }

      if (!('Notification' in window) || !('serviceWorker' in navigator)) {
        throw new Error('This browser cannot show alerts. On iPhone, add BGLRR to your Home Screen first.');
      }

      const permission = await Notification.requestPermission();
      setNotif(permission === 'default' ? 'prompt' : (permission as Perm));
      if (permission !== 'granted') {
        if (permission === 'denied') setSteps(blockedSteps(false, 'Notifications'));
        throw new Error('Notifications are blocked for this site.');
      }

      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) throw new Error('Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY.');

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key),
        }));

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Browser returned an incomplete subscription.');
      }

      const res = await savePushSubscription({
        userId: null,
        role: 'responder',
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      });
      if (!res.success) throw new Error(res.error || 'Server rejected the subscription.');

      setMessage({ tone: 'ok', text: 'Alerts are on for this browser.' });
    } catch (err) {
      setMessage({ tone: 'bad', text: err instanceof Error ? err.message : 'Could not turn on alerts.' });
    } finally {
      setBusy(false);
    }
  };

  const allowLocation = () => {
    setMessage(null);
    setSteps(null);
    if (!('geolocation' in navigator)) {
      setLoc('unsupported');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setLoc('granted');
        setLocServices(true);
        setMessage({ tone: 'ok', text: 'Location is on.' });
      },
      (err) => {
        const failure = geoFailure(err);
        if (failure === 'denied') {
          if (native) {
            setLoc('prompt');
            setMessage({
              tone: 'bad',
              text: 'Location is off. Turn it on in the settings screen that opened, then come back.',
            });
            AlarmChannels.openAppSettings().catch(() => setSteps(blockedSteps(true, 'Location')));
          } else {
            setLoc('denied');
            setSteps(blockedSteps(false, 'Location'));
            setMessage({ tone: 'bad', text: 'Location is blocked, so your team cannot see you on the map.' });
          }
        } else if (failure === 'unavailable') {
          // The phone's own location service is switched off.
          setLocServices(false);
          setMessage({
            tone: 'bad',
            text: native
              ? "Your phone's location is off. Turn it on in the screen that opened, then try again."
              : "Your device's location service is off. Turn it on, then try again.",
          });
          if (native) AlarmChannels.openLocationSettings().catch(() => {});
        } else {
          setMessage({ tone: 'bad', text: 'Could not get your location. Try again with a clear view of the sky.' });
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const allowMic = async () => {
    setMessage(null);
    setSteps(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMic('unsupported');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMic('granted');
      setMessage({ tone: 'ok', text: 'Microphone is on.' });
    } catch (err) {
      switch (mediaFailure(err)) {
        case 'denied':
          if (native) {
            setMic('prompt');
            setMessage({
              tone: 'bad',
              text: 'Microphone is off. Turn it on in the settings screen that opened, then come back.',
            });
            AlarmChannels.openAppSettings().catch(() => setSteps(blockedSteps(true, 'Microphone')));
          } else {
            setMic('denied');
            setSteps(blockedSteps(false, 'Microphone'));
            setMessage({ tone: 'bad', text: 'Microphone is blocked, so you cannot talk with residents.' });
          }
          break;
        case 'no-device':
          setMessage({ tone: 'bad', text: 'No microphone was found on this phone.' });
          break;
        case 'busy':
          setMessage({
            tone: 'bad',
            text: 'The microphone is being used by another app. Close that app, then try again.',
          });
          break;
        default:
          setMessage({ tone: 'bad', text: 'Could not turn on the microphone. Try again.' });
      }
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-slate-50 p-5 pb-8 text-slate-900 shadow-2xl"
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-300" />

        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Responder</p>
            <h2 className="text-xl font-extrabold">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-white px-4 py-2 text-sm font-bold shadow-sm"
          >
            Done
          </button>
        </div>

        {message && (
          <div
            role="status"
            className={`mb-4 rounded-2xl px-4 py-3 text-sm font-medium ${
              message.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {message.text}
          </div>
        )}

        {steps && (
          <div role="alert" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-bold">How to turn it on</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 leading-relaxed">
              {steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        <DutyStatusCard />
        <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Alerts</p>
        <div className="mb-5 overflow-hidden rounded-2xl bg-white shadow-sm">
          <SettingRow
            first
            title="Emergency notifications"
            subtitle={
              native
                ? 'Alerts on this phone, even when the app is closed.'
                : 'Alerts in this browser when a new emergency comes in.'
            }
            badge={<PermBadge state={notif} />}
            onClick={turnOnNotifications}
            disabled={busy || notif === 'unsupported'}
          />
          <SettingRow
            title="Alarm sound"
            subtitle="Sounds when a new emergency comes in while this page is open."
            badge={
              <span
                className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                  soundOn ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {soundOn ? 'On' : 'Off'}
              </span>
            }
            onClick={toggleSound}
          />
            <RingerSettingRow />
          <FullScreenAlertRow />
        </div>
        <div className="mb-5">
          <AlarmSettings />
        </div>

        <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Location</p>
        <div className="mb-5 overflow-hidden rounded-2xl bg-white shadow-sm">
          <SettingRow
            first
            title="Location"
            subtitle={
              locServices
                ? 'Only shared while you are joined to an incident.'
                : "Your phone's location is off. Tap to turn it on."
            }
            badge={<PermBadge state={locServices ? loc : 'prompt'} />}
            onClick={allowLocation}
          />
        </div>

        <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Voice</p>
        <div className="mb-5 overflow-hidden rounded-2xl bg-white shadow-sm">
          <SettingRow
            first
            title="Microphone"
            subtitle="Lets you talk with residents during an incident."
            badge={<PermBadge state={mic} />}
            onClick={allowMic}
          />
        </div>

        <p className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-slate-400">Account</p>
        <form
          action={async () => {
            // Stop background GPS before signing out, so location stops with the session.
            await stopNativeGps().catch(() => {});
            await logout('responder', getDeviceToken() ?? undefined);
          }}
        >
          <button
            type="submit"
            className="w-full rounded-2xl border border-red-200 bg-white py-3.5 text-sm font-bold text-red-700"
          >
            Log out
          </button>
        </form>

        <p className="pt-4 text-center text-xs text-slate-400">
          {native ? 'BGLRR app' : 'BGLRR in browser'}
        </p>
      </div>
    </div>
  );
}