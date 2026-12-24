'use client';

// Responder home screen. Two lists:
// - Not claimed: claiming makes you the lead, who talks to the resident on the call.
// - Claimed: joining makes you a backup, who shares location with the team but never
//   talks to the resident.
// While you're on an incident, the lists are replaced by that incident's card.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Capacitor } from '@capacitor/core';
import { createClient } from '@/utils/supabase/client';
import { savePushSubscription } from '@/app/actions/notify';
import {
  abortAssignment,
  claimOrAssist,
  getAssignmentDetails,
  getResponderDashboard,
  resolveEmergency,
  type AssignmentDetails,
  type EmergencyRow,
  type MyIncident,
} from '@/app/actions/responder';
import { logout } from '@/app/actions/auth';
import { getDeviceToken } from '@/lib/native-push-token';
import NotesPanel from '@/components/call/notes-panel';
import ResponderLocationShare from '@/components/responder-comps/responder-location';
import TeamLocationShare from '@/components/responder-comps/team-location-share';
import IosLocationNotice from '@/components/responder-comps/ios-notify';
import NativePush from '@/components/responder-comps/native-push';
import NativeGps from '@/components/responder-comps/native-gps';

type Banner = { type: 'success' | 'error'; text: string } | null;
type ResolveResult = { success: true } | { success: false; error: string };
type Dashboard = { standby: EmergencyRow[]; assistable: EmergencyRow[]; mine: MyIncident | null };

const VIBRATION_PATTERN = [250, 100, 250, 100, 250, 400, 700, 150, 700];
const callKey = (id: number) => `responder-call-${id}`;

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function timeAgo(iso: string) {
  const mins = Math.floor(Math.max(0, Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleString('en-PH');
}

export default function ResponderDashboardPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [data, setData] = useState<Dashboard>({ standby: [], assistable: [], mine: null });
  const [details, setDetails] = useState<AssignmentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [isNative, setIsNative] = useState(false);
  const [openingCall, setOpeningCall] = useState(false);
  const [alertsOn, setAlertsOn] = useState(false);
  const [subscribing, setSubscribing] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mineIdRef = useRef<number | null>(null);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { standby, assistable, mine } = data;
  const mineId = mine?.emergency.id ?? null;
  const mineRole = mine?.role ?? null;

  const load = useCallback(async () => {
    const res = await getResponderDashboard();
    if (res.success) {
      setData({ standby: res.standby, assistable: res.assistable, mine: res.mine });
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    setLoading(false);
  }, []);

  const scheduleLoad = useCallback(() => {
    if (refetchTimer.current) clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(load, 250);
  }, [load]);

  useEffect(() => {
    mineIdRef.current = mineId;
  }, [mineId]);

  useEffect(() => {
    setIsNative(Capacitor.isNativePlatform());
  }, []);

  // Initial load, and whether this browser already has web alerts on.
  useEffect(() => {
    load();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration('/sw.js')
        .then(async (reg) => {
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          setAlertsOn(!!sub);
        })
        .catch(() => {});
    }
    return () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [load]);

  // Lead only: resident details and operator notes.
  useEffect(() => {
    if (mineId === null || mineRole !== 'lead') {
      setDetails(null);
      return;
    }
    let cancelled = false;
    getAssignmentDetails(mineId).then((res) => {
      if (!cancelled) setDetails(res.success ? res.details : null);
    });
    return () => {
      cancelled = true;
    };
  }, [mineId, mineRole]);

  // A lead who already started this call on this device goes straight back to it.
  useEffect(() => {
    if (loading || mineId === null || mineRole !== 'lead') return;
    const state = localStorage.getItem(callKey(mineId));
    if (state === 'joined' || state === 'autojoin') {
      setOpeningCall(true);
      router.replace(`/pwa/responder/call/emergency-${mineId}`);
    }
  }, [mineId, mineRole, loading, router]);

  // Realtime: new standby emergencies, the resident pin, and who is on which incident.
  useEffect(() => {
    const channel = supabase
      .channel('responder-dashboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_req' },
        (payload: any) => {
          const row = payload.new ?? {};
          const currentMineId = mineIdRef.current;

          if (row.status === 'on-standby' && payload.old?.status !== 'on-standby') {
            audioRef.current?.play().catch(() => {});
            if (Notification.permission === 'granted' && document.visibilityState === 'hidden') {
              navigator.serviceWorker.getRegistration('/sw.js').then((reg) => {
                reg?.showNotification('🚨 Emergency Dispatch Alert', {
                  body: row.resident_description || 'New emergency. Tap to claim.',
                  tag: `emergency-${row.id}`,
                  requireInteraction: true,
                  renotify: true,
                  vibrate: VIBRATION_PATTERN,
                  data: { url: '/pwa/responder/dashboard' },
                } as NotificationOptions);
              });
            }
          }

          // Resident pin on my incident: update in place, no full reload.
          if (
            payload.eventType === 'UPDATE' &&
            currentMineId !== null &&
            row.id === currentMineId &&
            row.status === 'resolving'
          ) {
            setData((prev) =>
              prev.mine && prev.mine.emergency.id === row.id
                ? {
                    ...prev,
                    mine: {
                      ...prev.mine,
                      emergency: {
                        ...prev.mine.emergency,
                        current_latitude: row.current_latitude,
                        current_longitude: row.current_longitude,
                        updated_at: row.updated_at,
                      },
                    },
                  }
                : prev
            );
            return;
          }

          scheduleLoad();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_responders' },
        () => scheduleLoad()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, scheduleLoad]);

  const handleEnableAlerts = async () => {
    setSubscribing(true);
    setBanner(null);
    try {
      // Unlock audio from this tap so later alerts can play.
      if (!audioRef.current) audioRef.current = new Audio('/beep.mp3');
      audioRef.current.play().then(() => audioRef.current?.pause()).catch(() => {});

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Notifications are blocked for this site.');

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

      setAlertsOn(true);
      setBanner({ type: 'success', text: 'Alerts are on for this device.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not enable alerts.' });
    } finally {
      setSubscribing(false);
    }
  };

  // Claim a standby emergency, or join a claimed one as backup. The server decides the role.
  const handleClaim = async (id: number) => {
    setBusyId(id);
    setBanner(null);
    const res = await claimOrAssist(id);
    if (res.success) {
      setBanner({
        type: 'success',
        text: res.isLead
          ? `You claimed #${id}. You're the lead and can talk to the resident.`
          : `You joined #${id} as a backup.`,
      });
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    await load();
    setBusyId(null);
  };

  const handleAbort = async (id: number) => {
    if (!window.confirm('Step back from this emergency?')) return;
    setBusyId(id);
    setBanner(null);
    const res = await abortAssignment(id);
    setBanner(
      res.success
        ? { type: 'success', text: `You stepped back from #${id}.` }
        : { type: 'error', text: res.error }
    );
    await load();
    setBusyId(null);
  };

  // NotesPanel shows any error and keeps the draft if this fails.
  const handleResolve = async (notes: string, photo: File | null): Promise<ResolveResult> => {
    if (!mine || mine.role !== 'lead') {
      return { success: false, error: 'Only the lead can resolve this emergency.' };
    }
    const id = mine.emergency.id;
    setBusyId(id);
    setBanner(null);
    const res = await resolveEmergency(id, notes, photo);
    setBusyId(null);
    if (res.success) {
      localStorage.removeItem(callKey(id));
      setBanner({ type: 'success', text: `#${id} is resolved.` });
      await load();
    }
    return res;
  };

  const handleJoinCall = (id: number) => {
    localStorage.setItem(callKey(id), 'autojoin');
    router.push(`/pwa/responder/call/emergency-${id}`);
  };

  if (openingCall) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">
        Opening your call…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-10 text-slate-900">
      <header className="flex items-center justify-between bg-slate-900 px-5 pb-5 pt-6 text-white">
        <div>
          <p className="text-xs text-slate-400">Barangay Greater Lagro</p>
          <h1 className="text-xl font-extrabold">Responder</h1>
        </div>
        <form action={() => logout('responder', getDeviceToken() ?? undefined)}>
          <button
            type="submit"
            className="rounded-xl border border-white/20 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Log out
          </button>
        </form>
      </header>

      <main className="space-y-5 p-4">
        <NativeGps />
        <NativePush />
        <IosLocationNotice />

        {banner && (
          <div
            role="status"
            className={`rounded-2xl px-4 py-3 text-sm font-medium ${
              banner.type === 'success' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : mine ? (
          <CurrentIncident
            incident={mine}
            details={details}
            busy={busyId === mine.emergency.id}
            onResolve={handleResolve}
            onAbort={handleAbort}
            onJoinCall={() => handleJoinCall(mine.emergency.id)}
          />
        ) : (
          <>
            <IncidentList
              title="Not claimed"
              hint="Claim it to take the lead. You talk to the resident on the call."
              empty="No emergencies waiting right now."
              items={standby}
              actionLabel="Claim"
              accent="red"
              busyId={busyId}
              onAction={handleClaim}
            />
            <IncidentList
              title="Claimed"
              hint="A lead is already on the call. Join to help as a backup."
              empty="No claimed emergencies right now."
              items={assistable}
              actionLabel="Join as backup"
              accent="sky"
              busyId={busyId}
              onAction={handleClaim}
            />
          </>
        )}

        {/* Web alerts are for iPhone and browsers. The Android app uses FCM instead. */}
        {!isNative && (
          <section className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-sm font-bold">Alerts on this browser</p>
            <p className="text-xs text-slate-500">
              {alertsOn ? 'On for this device.' : 'Turn on to get an alert when an emergency comes in.'}
            </p>
            <button
              type="button"
              onClick={handleEnableAlerts}
              disabled={subscribing}
              className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              {subscribing ? 'Turning on…' : alertsOn ? 'Re-sync' : 'Turn on alerts'}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

/* ------------------------------ Current incident ------------------------------ */

function CurrentIncident({
  incident,
  details,
  busy,
  onResolve,
  onAbort,
  onJoinCall,
}: {
  incident: MyIncident;
  details: AssignmentDetails | null;
  busy: boolean;
  onResolve: (notes: string, photo: File | null) => Promise<ResolveResult>;
  onAbort: (id: number) => void;
  onJoinCall: () => void;
}) {
  const { emergency, role, myStatus } = incident;
  const isLead = role === 'lead';
  const lat = emergency.current_latitude;
  const lng = emergency.current_longitude;
  const hasPin = lat != null && lng != null;

  return (
    <>
      {/* Both roles share GPS with the team. Only the lead shares into the call. */}
      <TeamLocationShare
        key={`team-${emergency.id}`}
        emergencyId={emergency.id}
        myStatus={myStatus}
        incidentLat={lat}
        incidentLng={lng}
      />
      {isLead && <ResponderLocationShare key={`call-${emergency.id}`} emergencyId={emergency.id} />}

      <section
        className={`space-y-4 rounded-3xl border-2 bg-white p-5 shadow-sm ${
          isLead ? 'border-emerald-500' : 'border-sky-500'
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold text-white ${
              isLead ? 'bg-emerald-600' : 'bg-sky-600'
            }`}
          >
            {isLead ? 'You are the lead' : 'You are backing up'}
          </span>
          <span className="text-xs text-slate-500">
            #{emergency.id} · {timeAgo(emergency.created_at)}
          </span>
        </div>

        <div>
          <p className="text-lg font-extrabold uppercase">{emergency.category}</p>
          <p className="mt-1 text-sm leading-relaxed text-slate-700">
            {emergency.resident_description || 'No description.'}
          </p>
        </div>

        {emergency.emergency_clip && <ClipPlayer src={emergency.emergency_clip} />}

        {isLead ? (
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4">
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Resident</p>
              <p className="mt-1 font-semibold">{details?.resident?.name ?? 'Loading…'}</p>
              {details?.resident?.contact && (
                <a href={`tel:${details.resident.contact}`} className="text-sm font-semibold text-emerald-700">
                  {details.resident.contact}
                </a>
              )}
            </div>
            <div>
              <p className="text-xs font-bold uppercase text-slate-500">Operator notes</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                {details === null ? 'Loading…' : details.operatorNotes?.trim() || 'No operator notes.'}
              </p>
            </div>
          </div>
        ) : (
          <p className="rounded-2xl bg-sky-50 p-4 text-sm text-sky-900">
            The lead is on the call with the resident. You are sharing your location with the team.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          {hasPin && (
            <a
              href={`https://www.google.com/maps?q=${lat},${lng}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-2xl border border-slate-200 py-3 text-center text-sm font-bold text-slate-800"
            >
              Open pin in Maps
            </a>
          )}
          <Link
            href={`/pwa/responder/incident/emergency-${emergency.id}`}
            className="rounded-2xl border border-slate-200 py-3 text-center text-sm font-bold text-slate-800"
          >
            Team map
          </Link>
        </div>

        {isLead ? (
          <>
            <button
              type="button"
              onClick={onJoinCall}
              className="w-full rounded-2xl bg-slate-900 py-3.5 text-sm font-bold text-white"
            >
              Join voice call
            </button>
            <NotesPanel key={emergency.id} emergencyId={emergency.id} onResolve={onResolve} />
          </>
        ) : (
          <button
            type="button"
            onClick={() => onAbort(emergency.id)}
            disabled={busy}
            className="w-full rounded-2xl border border-red-200 py-3 text-sm font-bold text-red-700 disabled:opacity-50"
          >
            {busy ? 'Stepping back…' : 'Step back'}
          </button>
        )}
      </section>
    </>
  );
}

/* ------------------------------ Lists ------------------------------ */

function IncidentList({
  title,
  hint,
  empty,
  items,
  actionLabel,
  accent,
  busyId,
  onAction,
}: {
  title: string;
  hint: string;
  empty: string;
  items: EmergencyRow[];
  actionLabel: string;
  accent: 'red' | 'sky';
  busyId: number | null;
  onAction: (id: number) => void;
}) {
  const border = accent === 'red' ? 'border-red-500' : 'border-sky-500';
  const button = accent === 'red' ? 'bg-red-600' : 'bg-sky-600';

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-extrabold">
          {title} <span className="font-semibold text-slate-500">({items.length})</span>
        </h2>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
          {empty}
        </div>
      ) : (
        items.map((item) => (
          <article
            key={item.id}
            className={`space-y-3 rounded-3xl border-l-[6px] ${border} bg-white p-5 shadow-sm`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase">{item.category}</span>
              <span className="text-xs text-slate-500">
                #{item.id} · {timeAgo(item.created_at)}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              {item.resident_description || 'No description.'}
            </p>
            {item.emergency_clip && <ClipPlayer src={item.emergency_clip} />}
            <button
              type="button"
              onClick={() => onAction(item.id)}
              disabled={busyId === item.id}
              className={`w-full rounded-2xl ${button} py-3.5 text-sm font-bold text-white disabled:opacity-50`}
            >
              {busyId === item.id ? 'Working…' : actionLabel}
            </button>
          </article>
        ))
      )}
    </section>
  );
}

function ClipPlayer({ src }: { src: string }) {
  return (
    <video src={src} controls playsInline preload="metadata" className="max-h-64 w-full rounded-2xl bg-black" />
  );
}