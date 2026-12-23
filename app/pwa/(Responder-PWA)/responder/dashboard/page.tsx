'use client';

// app/pwa/(Responder-PWA)/responder/dashboard/page.tsx
// Responder home screen. Shows the one incident this responder is on (as lead or
// backup), or the lists to claim a standby incident or assist one already claimed.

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
type PushStatus = 'checking' | 'subscribed' | 'unsubscribed' | 'denied' | 'unsupported' | 'insecure';
type ResolveResult = { success: true } | { success: false; error: string };
type Dashboard = { standby: EmergencyRow[]; assistable: EmergencyRow[]; mine: MyIncident | null };

const VIBRATION_PATTERN = [250, 100, 250, 100, 250, 400, 700, 150, 700];

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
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

const STATUS_STYLES: Record<PushStatus, string> = {
  checking: 'bg-slate-100 text-slate-600 ring-slate-200',
  subscribed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  unsubscribed: 'bg-amber-50 text-amber-700 ring-amber-200',
  denied: 'bg-red-50 text-red-700 ring-red-200',
  unsupported: 'bg-slate-100 text-slate-600 ring-slate-200',
  insecure: 'bg-red-50 text-red-700 ring-red-200',
};

const STATUS_LABEL: Record<PushStatus, string> = {
  checking: 'Checking…',
  subscribed: 'Active',
  unsubscribed: 'Off',
  denied: 'Blocked',
  unsupported: 'Unsupported',
  insecure: 'Needs HTTPS',
};

// Per-emergency call state on this device: 'autojoin' (Join tapped) or 'joined'.
const callKey = (id: number) => `responder-call-${id}`;

export default function ResponderDashboardPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [data, setData] = useState<Dashboard>({ standby: [], assistable: [], mine: null });
  const [details, setDetails] = useState<AssignmentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [openingCall, setOpeningCall] = useState(false);

  const [pushStatus, setPushStatus] = useState<PushStatus>('checking');
  const [subscribing, setSubscribing] = useState(false);
  const [isNative, setIsNative] = useState(false);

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

  // Lead only: operator notes and resident details.
  // NOTE: the server returns these only to the lead, so backups see "Loading…" if this is ever called for them.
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

  // A lead who already joined this call on this device goes straight back to it.
  useEffect(() => {
    if (loading || mineId === null || mineRole !== 'lead') return;
    const state = localStorage.getItem(callKey(mineId));
    if (state === 'joined' || state === 'autojoin') {
      setOpeningCall(true);
      router.replace(`/pwa/responder/call/emergency-${mineId}`);
    }
  }, [mineId, mineRole, loading, router]);

  useEffect(() => {
    setIsNative(Capacitor.isNativePlatform());
  }, []);

  // Initial load + push subscription state.
  useEffect(() => {
    load();

    if (!window.isSecureContext) {
      setPushStatus('insecure');
    } else if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setPushStatus('unsupported');
    } else if (Notification.permission === 'denied') {
      setPushStatus('denied');
    } else {
      navigator.serviceWorker.getRegistration('/sw.js').then(async (reg) => {
        if (!reg) {
          setPushStatus('unsubscribed');
          return;
        }
        const sub = await reg.pushManager.getSubscription();
        setPushStatus(sub ? 'subscribed' : 'unsubscribed');
      });
    }

    return () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [load]);

  // Realtime: standby alerts, the resident pin on this responder's incident,
  // and any change to who is on which incident.
  useEffect(() => {
    const channel = supabase
      .channel('responder-dashboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_req' },
        (payload: any) => {
          const row = payload.new ?? {};
          const currentMineId = mineIdRef.current;

          const becameStandby =
            row.status === 'on-standby' && payload.old?.status !== 'on-standby';

          if (becameStandby) {
            audioRef.current?.play().catch(() => {});

            if (Notification.permission === 'granted' && document.visibilityState === 'hidden') {
              navigator.serviceWorker.getRegistration('/sw.js').then((reg) => {
                reg?.showNotification('🚨 Emergency Dispatch Alert', {
                  body: row.resident_description || 'New emergency on standby. Tap to claim.',
                  tag: `emergency-${row.id}`,
                  requireInteraction: true,
                  renotify: true,
                  vibrate: VIBRATION_PATTERN,
                  data: {
                    url: '/pwa/responder/dashboard',
                    latitude: row.current_latitude ?? null,
                    longitude: row.current_longitude ?? null,
                  },
                } as NotificationOptions);
              });
            }
          }

          // Resident pin on this responder's incident: patch in place.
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
      // NOTE: any change to who is on an incident reloads the whole dashboard.
      // Fine for now; cheaper if we patch just the affected row later.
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
      // Unlock audio from this user gesture so later alerts can play.
      if (!audioRef.current) audioRef.current = new Audio('/beep.mp3');
      audioRef.current.play().then(() => audioRef.current?.pause()).catch(() => {});

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushStatus(permission === 'denied' ? 'denied' : 'unsubscribed');
        throw new Error(
          permission === 'denied'
            ? 'Notifications are blocked. Allow them in your browser site settings.'
            : 'Notification permission was dismissed.'
        );
      }

      if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        throw new Error('Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY in environment.');
      }

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
        });
      }

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Browser returned an incomplete push subscription.');
      }

      const res = await savePushSubscription({
        userId: null,
        role: 'responder',
        endpoint: subJson.endpoint,
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
      });

      if (!res.success) throw new Error(res.error || 'Server rejected the subscription.');

      setPushStatus('subscribed');
      setBanner({ type: 'success', text: 'Dispatch alerts are active on this device.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to enable alerts.' });
    } finally {
      setSubscribing(false);
    }
  };

  // Claim a standby incident, or assist one already claimed. The server decides the role.
  const handleClaim = async (id: number) => {
    setBusyId(id);
    setBanner(null);
    const res = await claimOrAssist(id);
    if (res.success) {
      setBanner({
        type: 'success',
        text: res.isLead
          ? `You claimed Emergency #${id}. Your location is now shared with the resident.`
          : `You joined Emergency #${id} as a backup. Your location is shared with the team.`,
      });
    } else {
      setBanner({ type: 'error', text: res.error });
    }
    await load();
    setBusyId(null);
  };

  // Backups step back. The lead cannot abort; the server rejects it.
  const handleAbort = async (id: number) => {
    if (!window.confirm('Step back from this incident? Your location will stop being shared for it.')) {
      return;
    }
    setBusyId(id);
    setBanner(null);
    const res = await abortAssignment(id);
    setBanner(
      res.success
        ? { type: 'success', text: `You stepped back from Emergency #${id}.` }
        : { type: 'error', text: res.error }
    );
    await load();
    setBusyId(null);
  };

  // Saves notes, the optional scene photo, and resolves. Lead only.
  // NotesPanel's confirm sheet shows any error and keeps the draft if this fails.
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
      setBanner({ type: 'success', text: `Emergency #${id} marked as resolved.` });
      await load();
    }
    return res;
  };

  // Join is the only way into the call (lead only). It marks the assignment so the call page
  // connects once and later visits go straight to the call.
  const handleJoin = (id: number) => {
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

  const pushDisabled = subscribing || pushStatus === 'unsupported' || pushStatus === 'insecure';

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <header className="bg-slate-900 px-5 pb-4 pt-6 text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">Live dispatch</p>
        <h1 className="mt-0.5 text-xl font-extrabold">Responder Dashboard</h1>
        <p className="text-xs text-slate-400">Barangay Greater Lagro (BGLRR)</p>
        <form action={() => logout('responder', getDeviceToken() ?? undefined)}>
          <button type="submit" className="mt-3 rounded-xl border border-white/20 px-3 py-1.5 text-xs font-semibold text-white">
            Log out
          </button>
        </form>
      </header>

      <main className="flex flex-1 flex-col gap-4 overflow-auto p-4 pb-40">
        <NativeGps />
        <NativePush />
        <IosLocationNotice />
        {/* Dispatch alerts: web push for iPhone and browsers only. The Android app uses FCM. */}
        {!isNative && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Dispatch alerts</h2>
              <p className="text-xs text-slate-500">Get alerted when an emergency goes on standby.</p>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[pushStatus]}`}>
              {STATUS_LABEL[pushStatus]}
            </span>
          </div>

          <button
            onClick={handleEnableAlerts}
            disabled={pushDisabled}
            className="w-full rounded-2xl bg-red-600 py-3 text-sm font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {subscribing
              ? 'Enabling alerts…'
              : pushStatus === 'subscribed'
              ? 'Re-sync this device'
              : 'Enable dispatch alerts'}
          </button>

          {pushStatus === 'denied' && (
            <p className="text-xs text-red-600">
              Notifications are blocked for this site. Re-enable them in your browser&apos;s site settings, then reload.
            </p>
          )}
          {pushStatus === 'insecure' && (
            <p className="text-xs text-red-600">Push alerts require HTTPS or localhost.</p>
          )}
        </section>
        )}

        {banner && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {banner.text}
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : mine ? (
          <>
            {/* Both roles share GPS with the team (team map). */}
            <TeamLocationShare
              key={`team-${mine.emergency.id}`}
              emergencyId={mine.emergency.id}
              myStatus={mine.myStatus}
              incidentLat={mine.emergency.current_latitude}
              incidentLng={mine.emergency.current_longitude}
            />
            {/* NOTE: only the lead shares GPS into the call channel. Backups must never run this. */}
            {mine.role === 'lead' && (
              <ResponderLocationShare key={`call-${mine.emergency.id}`} emergencyId={mine.emergency.id} />
            )}
            {mine.role === 'lead' ? (
              <LeadAssignment emergency={mine.emergency} details={details} onResolve={handleResolve} />
            ) : (
              <BackupAssignment
                incident={mine}
                busy={busyId === mine.emergency.id}
                onAbort={handleAbort}
              />
            )}
          </>
        ) : (
          <>
            {/* NOTE: lists are hidden while this responder is on an incident (see getResponderDashboard). */}
            <IncidentList
              title={`On standby (${standby.length})`}
              emptyText="No emergencies on standby right now."
              items={standby}
              busyId={busyId}
              tone="standby"
              actionLabel="Claim emergency"
              onAction={handleClaim}
              onRefresh={load}
            />
            <IncidentList
              title={`Claimed, backup needed (${assistable.length})`}
              emptyText="No claimed emergencies need backup right now."
              items={assistable}
              busyId={busyId}
              tone="assist"
              actionLabel="Assist / Backup"
              onAction={handleClaim}
              onRefresh={load}
            />
          </>
        )}
      </main>

      {/* NOTE: the fixed bottom bar only shows for the lead. Backups reach the call? No: they get no token. */}
      {mine?.role === 'lead' && (
        <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white px-4 pb-6 pt-3">
          <button
            onClick={() => handleJoin(mine.emergency.id)}
            className="block w-full rounded-2xl bg-slate-900 py-3.5 text-center text-sm font-bold text-white"
          >
            Join voice call
          </button>
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Clip player ---------------------------------- */

function ClipPlayer({ src }: { src: string }) {
  return (
    <video
      src={src}
      controls
      playsInline
      preload="metadata"
      className="max-h-64 w-full rounded-2xl bg-black"
    />
  );
}

/* ----------------------------- Lead assignment ------------------------------ */

function LeadAssignment({
  emergency,
  details,
  onResolve,
}: {
  emergency: EmergencyRow;
  details: AssignmentDetails | null;
  onResolve: (notes: string, photo: File | null) => Promise<ResolveResult>;
}) {
  const coords =
    emergency.current_latitude != null && emergency.current_longitude != null
      ? { lat: emergency.current_latitude, lng: emergency.current_longitude }
      : null;

  return (
    <section className="space-y-4 rounded-3xl border-2 border-emerald-500 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
          Lead responder
        </span>
        <span className="text-xs text-slate-500">
          #{emergency.id} · {timeAgo(emergency.created_at)}
        </span>
      </div>

      <div>
        <span className="rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
          {emergency.category}
        </span>
      </div>

      {/* Resident details */}
      <div className="rounded-2xl bg-slate-50 p-4">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Resident</h3>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {details?.resident?.name ?? 'Loading…'}
        </p>
        {details?.resident?.contact && (
          <a href={`tel:${details.resident.contact}`} className="mt-1 inline-block text-sm font-semibold text-emerald-700">
            {details.resident.contact}
          </a>
        )}
        <p className="mt-2 text-[15px] leading-relaxed text-slate-700">
          {emergency.resident_description || 'No description provided.'}
        </p>
      </div>

      {/* Operator notes */}
      <div className="rounded-2xl bg-slate-50 p-4">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Operator notes</h3>
        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
          {details === null
            ? 'Loading…'
            : details.operatorNotes?.trim() || 'No operator notes.'}
        </p>
      </div>

      {emergency.emergency_clip && <ClipPlayer src={emergency.emergency_clip} />}

      {/* Resident location: the pin from the resident's device, not yours */}
      {coords && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700">
            <span className="font-sans font-semibold text-slate-500">Resident location</span>
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            <span className="font-sans text-slate-400">
              · updated {timeAgo(emergency.updated_at ?? emergency.created_at)}
            </span>
          </div>
          <CopyMapLink lat={coords.lat} lng={coords.lng} />
        </div>
      )}

      <Link
        href={`/pwa/responder/incident/emergency-${emergency.id}`}
        className="block w-full rounded-2xl border border-slate-200 bg-white py-3 text-center text-sm font-bold text-slate-800"
      >
        Open team map
      </Link>

      {/* Notes and resolve. Keyed by id so each emergency gets its own draft. */}
      <NotesPanel key={emergency.id} emergencyId={emergency.id} onResolve={onResolve} />
    </section>
  );
}

/* ----------------------------- Backup assignment ---------------------------- */

function BackupAssignment({
  incident,
  busy,
  onAbort,
}: {
  incident: MyIncident;
  busy: boolean;
  onAbort: (id: number) => void;
}) {
  const { emergency, myStatus, arrivedAt } = incident;
  const coords =
    emergency.current_latitude != null && emergency.current_longitude != null
      ? { lat: emergency.current_latitude, lng: emergency.current_longitude }
      : null;

  return (
    <section className="space-y-4 rounded-3xl border-2 border-sky-500 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-sky-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
          Backup responder
        </span>
        <span className="text-xs text-slate-500">
          #{emergency.id} · {timeAgo(emergency.created_at)}
        </span>
      </div>

      <div>
        <span className="rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
          {emergency.category}
        </span>
      </div>

      <div className="rounded-2xl bg-slate-50 p-4">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Your status</h3>
        <p className="mt-1 text-sm font-semibold text-slate-900">
          {myStatus === 'on_scene' ? 'On scene' : 'En route'}
          {arrivedAt ? ` · arrived ${timeAgo(arrivedAt)}` : ''}
        </p>
      </div>

      <div className="rounded-2xl bg-slate-50 p-4">
        <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Incident</h3>
        {/* NOTE: backups don't get resident name, contact, or operator notes. Confirm this is what you want. */}
        <p className="mt-1 text-[15px] leading-relaxed text-slate-700">
          {emergency.resident_description || 'No description provided.'}
        </p>
      </div>

      {emergency.emergency_clip && <ClipPlayer src={emergency.emergency_clip} />}

      {coords && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700">
            <span className="font-sans font-semibold text-slate-500">Resident location</span>
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            <span className="font-sans text-slate-400">
              · updated {timeAgo(emergency.updated_at ?? emergency.created_at)}
            </span>
          </div>
          <CopyMapLink lat={coords.lat} lng={coords.lng} />
        </div>
      )}

      <Link
        href={`/pwa/responder/incident/emergency-${emergency.id}`}
        className="block w-full rounded-2xl bg-sky-600 py-3 text-center text-sm font-bold text-white"
      >
        Open team map
      </Link>

      <p className="text-xs leading-relaxed text-slate-500">
        The lead responder is on the call with the resident. You are sharing your location with the team.
      </p>

      <button
        type="button"
        onClick={() => onAbort(emergency.id)}
        disabled={busy}
        className="w-full rounded-2xl border border-red-200 bg-white py-3 text-sm font-bold text-red-700 disabled:opacity-50"
      >
        {busy ? 'Stepping back…' : 'Step back from this incident'}
      </button>
    </section>
  );
}

/**
 * Copies a plain map link to the resident's pin. It does not open navigation
 * and does not share anything by itself. Paste it only if you need to send
 * the pin to someone else.
 */
function CopyMapLink({ lat, lng }: { lat: number; lng: number }) {
  const [copied, setCopied] = useState(false);
  const url = `https://www.google.com/maps?q=${lat},${lng}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this map link:', url);
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={copy}
        className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-sm font-bold text-slate-800"
      >
        {copied ? 'Link copied' : 'Copy map link'}
      </button>
      <p className="text-[11px] leading-snug text-slate-500">
        This only copies a map link to the resident&apos;s pin. Paste it into a message if you need to send
        the location to someone. It does not open navigation or share your position.
      </p>
    </div>
  );
}

/* ------------------------------- Incident lists ----------------------------- */

function IncidentList({
  title,
  emptyText,
  items,
  busyId,
  tone,
  actionLabel,
  onAction,
  onRefresh,
}: {
  title: string;
  emptyText: string;
  items: EmergencyRow[];
  busyId: number | null;
  tone: 'standby' | 'assist';
  actionLabel: string;
  onAction: (id: number) => void;
  onRefresh: () => void;
}) {
  const borderClass = tone === 'standby' ? 'border-red-600' : 'border-sky-500';
  const buttonClass = tone === 'standby' ? 'bg-emerald-600' : 'bg-sky-600';

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">{title}</h2>
        <button onClick={onRefresh} className="text-xs font-semibold text-slate-500 underline underline-offset-2">
          Refresh
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500">
          {emptyText}
        </div>
      ) : (
        items.map((item) => (
          <article key={item.id} className={`space-y-3 rounded-3xl border-l-[6px] ${borderClass} bg-white p-5 shadow-sm`}>
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {item.category}
              </span>
              <span className="text-xs text-slate-500">
                #{item.id} · {timeAgo(item.created_at)}
              </span>
            </div>

            {tone === 'assist' && (
              <p className="text-xs font-semibold text-sky-700">A lead is assigned. You can join as backup.</p>
            )}

            <p className="text-sm leading-relaxed text-slate-700">
              {item.resident_description || 'No description provided.'}
            </p>

            {item.emergency_clip && <ClipPlayer src={item.emergency_clip} />}

            {item.current_latitude != null && item.current_longitude != null && (
              <div className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 font-mono text-xs text-slate-700">
                <span className="font-sans font-semibold text-slate-500">Location</span>
                {item.current_latitude.toFixed(5)}, {item.current_longitude.toFixed(5)}
              </div>
            )}

            <button
              onClick={() => onAction(item.id)}
              disabled={busyId === item.id}
              className={`w-full rounded-2xl ${buttonClass} py-3.5 text-sm font-bold text-white disabled:opacity-50`}
            >
              {busyId === item.id ? 'Working…' : actionLabel}
            </button>
          </article>
        ))
      )}
    </section>
  );
}