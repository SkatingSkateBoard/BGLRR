'use client';

// app/pwa/(Responder-PWA)/responder/dashboard/page.tsx
// Dispatch alerts, the standby queue, and the active assignment with operator
// notes, resident details, a copy-link map pin, and live location from claim onward.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { savePushSubscription } from '@/app/actions/notify';
import {
  claimEmergency,
  getAssignmentDetails,
  getStandbyAndActiveEmergencies,
  resolveEmergency,
  type AssignmentDetails,
  type EmergencyRow,
} from '@/app/actions/responder';
import { logout } from '@/app/actions/auth';
import NotesPanel from '@/components/call/notes-panel';
import ResponderLocationShare from '@/components/responder-comps/responder-location';

type Banner = { type: 'success' | 'error'; text: string } | null;
type PushStatus = 'checking' | 'subscribed' | 'unsubscribed' | 'denied' | 'unsupported' | 'insecure';
type ResolveResult = { success: true } | { success: false; error: string };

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
//-----------------------------UI-----------------------------
const STATUS_STYLES: Record<PushStatus, string> = {
  checking: 'bg-linear-to-b from-white to-slate-200 text-slate-600 ring-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(15,23,42,0.12)]',
  subscribed: 'bg-linear-to-b from-emerald-50 to-emerald-200 text-emerald-800 ring-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(6,78,59,0.12)]',
  unsubscribed: 'bg-linear-to-b from-amber-50 to-amber-200 text-amber-800 ring-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(120,53,15,0.12)]',
  denied: 'bg-linear-to-b from-red-50 to-red-200 text-red-800 ring-red-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(127,29,29,0.12)]',
  unsupported: 'bg-linear-to-b from-white to-slate-200 text-slate-600 ring-slate-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(15,23,42,0.12)]',
  insecure: 'bg-linear-to-b from-red-50 to-red-200 text-red-800 ring-red-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(127,29,29,0.12)]',
};

const STATUS_LABEL: Record<PushStatus, string> = {
  checking: 'Checking…',
  subscribed: 'Active',
  unsubscribed: 'Off',
  denied: 'Blocked',
  unsupported: 'Unsupported',
  insecure: 'Needs HTTPS',
};

const ACTION_BUTTON_CLASS =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition duration-100 active:translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50';
const SECONDARY_BUTTON_CLASS =
  `${ACTION_BUTTON_CLASS} border-[#b7c3d1] bg-linear-to-b from-white to-[#d9e2ec] text-slate-700 shadow-[0_4px_8px_rgba(37,52,73,0.18),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(54,73,98,0.14)] hover:from-white hover:to-[#e8eef5] active:shadow-[0_1px_3px_rgba(37,52,73,0.16),inset_0_2px_4px_rgba(54,73,98,0.2)] focus-visible:outline-slate-600`;
const RED_BUTTON_CLASS =
  `${ACTION_BUTTON_CLASS} border-[#a92828] bg-linear-to-b from-[#f05b5b] to-[#a92323] text-white shadow-[0_5px_10px_rgba(169,35,35,0.32),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(0,0,0,0.16)] hover:from-[#fa7070] hover:to-[#b72a2a] active:shadow-[0_2px_4px_rgba(169,35,35,0.28),inset_0_2px_5px_rgba(80,10,10,0.38)] focus-visible:outline-red-700`;
const GREEN_BUTTON_CLASS =
  `${ACTION_BUTTON_CLASS} border-[#0b704d] bg-linear-to-b from-[#45c991] to-[#08734f] text-white shadow-[0_5px_10px_rgba(8,115,79,0.3),inset_0_1px_0_rgba(255,255,255,0.45),inset_0_-2px_0_rgba(0,0,0,0.16)] hover:from-[#59d8a2] hover:to-[#0a8058] active:shadow-[0_2px_4px_rgba(8,115,79,0.26),inset_0_2px_5px_rgba(0,50,35,0.38)] focus-visible:outline-emerald-800`;
const DARK_BUTTON_CLASS =
  `${ACTION_BUTTON_CLASS} border-[#14243a] bg-linear-to-b from-[#627590] to-[#253953] text-white shadow-[0_5px_10px_rgba(15,23,42,0.3),inset_0_1px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(0,0,0,0.22)] hover:from-[#7185a0] hover:to-[#304762] active:shadow-[0_2px_4px_rgba(15,23,42,0.24),inset_0_2px_5px_rgba(0,0,0,0.38)] focus-visible:outline-slate-900`;
const RAISED_PANEL_CLASS =
  'rounded-2xl border border-white/90 bg-linear-to-b from-white to-[#e4eaf2] shadow-[0_8px_18px_rgba(31,47,70,0.15),0_2px_3px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(54,73,98,0.08)]';
const INSET_PANEL_CLASS =
  'rounded-2xl border border-[#cbd5e1] bg-[#e8edf4] shadow-[inset_0_2px_5px_rgba(26,39,56,0.12),inset_0_-1px_0_rgba(255,255,255,0.7)]';

// Per-emergency call state on this device: 'autojoin' (Join tapped) or 'joined'.
const callKey = (id: number) => `responder-call-${id}`;

export default function ResponderDashboardPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

 const [standby, setStandby] = useState<EmergencyRow[]>([]);
  const [active, setActive] = useState<EmergencyRow | null>(null);
  const [details, setDetails] = useState<AssignmentDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [banner, setBanner] = useState<Banner>(null);
  const [openingCall, setOpeningCall] = useState(false);

  const [pushStatus, setPushStatus] = useState<PushStatus>('checking');
  const [subscribing, setSubscribing] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeIdRef = useRef<number | null>(null);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeId = active?.id ?? null;

  const load = useCallback(async () => {
    const res = await getStandbyAndActiveEmergencies();
    if (res.success) {
      setStandby(res.standby);
      setActive(res.active);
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
    activeIdRef.current = activeId;
  }, [activeId]);

  // Operator notes and resident details, loaded once per assignment.
  useEffect(() => {
    if (activeId === null) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    getAssignmentDetails(activeId).then((res) => {
      if (!cancelled) setDetails(res.success ? res.details : null);
    });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  // Responders who already joined this assignment on this device go straight back to the call.
  useEffect(() => {
    if (loading || activeId === null) return;
    const state = localStorage.getItem(callKey(activeId));
    if (state === 'joined' || state === 'autojoin') {
      setOpeningCall(true);
      router.replace(`/pwa/responder/call/emergency-${activeId}`);
    }
  }, [activeId, loading, router]);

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

  // Realtime: queue sync, standby alerts, and live coordinate patches on the active assignment.
  useEffect(() => {
    const channel = supabase
      .channel('responder-dashboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_req' },
        (payload: any) => {
          const row = payload.new ?? {};
          const currentActiveId = activeIdRef.current;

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

          // Resident pin updates on the active assignment: patch in place.
          if (
            payload.eventType === 'UPDATE' &&
            currentActiveId !== null &&
            row.id === currentActiveId &&
            row.status === 'resolving'
          ) {
            setActive((prev) =>
              prev && prev.id === row.id
                ? {
                    ...prev,
                    current_latitude: row.current_latitude,
                    current_longitude: row.current_longitude,
                    updated_at: row.updated_at,
                  }
                : prev
            );
            return;
          }

          scheduleLoad();
        }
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

  const handleClaim = async (id: number) => {
    setBusyId(id);
    setBanner(null);
    const res = await claimEmergency(id);
    setBanner(
      res.success
        ? { type: 'success', text: `You claimed Emergency #${id}. Your location is now shared with the resident.` }
        : { type: 'error', text: res.error }
    );
    await load();
    setBusyId(null);
  };

  // Saves notes, the optional scene photo, and resolves. NotesPanel's confirm
  // sheet shows any error and keeps the draft if this fails.
  const handleResolve = async (notes: string, photo: File | null): Promise<ResolveResult> => {
    if (!active) return { success: false, error: 'No active emergency.' };

    const id = active.id;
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

  // Join is the only way into the call. It marks the assignment so the call page
  // connects once and later visits go straight to the call.
  const handleJoin = (id: number) => {
    localStorage.setItem(callKey(id), 'autojoin');
    router.push(`/pwa/responder/call/emergency-${id}`);
  };

  if (openingCall) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-white px-4 text-center text-sm text-slate-500">
        Opening your call…
      </div>
    );
  }

  const pushDisabled = subscribing || pushStatus === 'unsupported' || pushStatus === 'insecure';

  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-hidden bg-white text-slate-900">
      <header className="sticky top-0 z-30 border-b-2 border-[#0b1423] bg-linear-to-b from-[#2f4565] to-[#15243a] px-4 pb-4 pt-[calc(env(safe-area-inset-top)+1rem)] text-white shadow-[0_5px_12px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.24)] sm:px-6">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">
              <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
              Live dispatch
            </p>
            <h1 className="mt-1 truncate text-lg font-extrabold sm:text-xl">Responder Dashboard</h1>
            <p className="truncate text-xs text-slate-400">Barangay Greater Lagro (BGLRR)</p>
          </div>
          <form action={() => logout('responder')} className="shrink-0">
            <button
              type="submit"
              className={`${DARK_BUTTON_CLASS} px-3 text-xs font-semibold`}
            >
              Log out
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-4 pb-32 sm:gap-5 sm:px-6 sm:py-6 sm:pb-36">
        {/* Dispatch alerts: push subscription for this device */}
        <section className={`${RAISED_PANEL_CLASS} space-y-3 p-4 sm:p-5`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-bold">Dispatch alerts</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">Get alerted when an emergency goes on standby.</p>
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[pushStatus]}`}>
              {STATUS_LABEL[pushStatus]}
            </span>
          </div>

          <button
            onClick={handleEnableAlerts}
            disabled={pushDisabled}
            className={`${RED_BUTTON_CLASS} w-full`}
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

        {banner && (
          <div
            role="status"
            className={`break-words rounded-2xl border px-4 py-3 text-sm font-medium shadow-[0_5px_12px_rgba(31,47,70,0.12),inset_0_1px_0_rgba(255,255,255,0.8)] ${
              banner.type === 'success'
                ? 'border-emerald-300 bg-linear-to-b from-emerald-50 to-emerald-100 text-emerald-900'
                : 'border-red-300 bg-linear-to-b from-red-50 to-red-100 text-red-900'
            }`}
          >
            {banner.text}
          </div>
        )}

        {loading ? (
          <p role="status" className={`${RAISED_PANEL_CLASS} p-6 text-center text-sm text-slate-500`}>Loading dispatch…</p>
        ) : active ? (
          <>
            {/* Shares this responder's GPS from claim onward, not only during the call. */}
            <ResponderLocationShare key={active.id} emergencyId={active.id} />
            <ActiveAssignment emergency={active} details={details} onResolve={handleResolve} />
          </>
        ) : (
          <StandbyList items={standby} busyId={busyId} onClaim={handleClaim} onRefresh={load} />
        )}
      </main>

      {active && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-[#b7c3d1] bg-linear-to-b from-[#f7faff] to-[#dce4ee] px-4 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-3 shadow-[0_-8px_24px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)]">
          <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Voice call ready</p>
              <p className="truncate text-xs text-slate-500">Emergency #{active.id}</p>
            </div>
            <button
              onClick={() => handleJoin(active.id)}
              className={`${DARK_BUTTON_CLASS} min-w-36 sm:min-w-44`}
            >
              Join voice call
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ----------------------------- Active Emergency Assignments ---------------------------- */

function ActiveAssignment({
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
    <section className="space-y-4 rounded-2xl border-2 border-[#16825d] bg-linear-to-b from-white to-[#e9f4ef] p-4 shadow-[0_10px_22px_rgba(20,90,66,0.18),inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-2px_0_rgba(20,90,66,0.1)] sm:space-y-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-emerald-800 bg-linear-to-b from-emerald-500 to-emerald-800 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-[0_2px_4px_rgba(6,78,59,0.25),inset_0_1px_0_rgba(255,255,255,0.3)]">
            Your assignment
          </span>
          <span className="rounded-full border border-red-200 bg-linear-to-b from-red-50 to-red-100 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-red-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
            {emergency.category}
          </span>
        </div>
        <span className="text-xs text-slate-500">
          #{emergency.id} · {timeAgo(emergency.created_at)}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Resident details */}
        <div className={`${INSET_PANEL_CLASS} min-w-0 p-4`}>
          <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Resident</h3>
          <p className="mt-1 break-words text-base font-semibold text-slate-900">
            {details?.resident?.name ?? 'Loading…'}
          </p>
          {details?.resident?.contact && (
            <a
              href={`tel:${details.resident.contact}`}
              className={`${SECONDARY_BUTTON_CLASS} mt-2 break-all text-emerald-700 focus-visible:outline-emerald-600`}
            >
              Call {details.resident.contact}
            </a>
          )}
          <p className="mt-3 break-words text-sm leading-relaxed text-slate-700">
            {emergency.resident_description || 'No description provided.'}
          </p>
        </div>

        {/* Operator notes */}
        <div className={`${INSET_PANEL_CLASS} min-w-0 p-4`}>
          <h3 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">Operator notes</h3>
          <p className="mt-2 break-words whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {details === null
              ? 'Loading…'
              : details.operatorNotes?.trim() || 'No operator notes.'}
          </p>
        </div>
      </div>

      {emergency.photo_emergency && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={emergency.photo_emergency}
          alt="Emergency photo"
          className="aspect-[16/9] max-h-80 w-full rounded-2xl border border-white object-cover shadow-[0_5px_12px_rgba(31,47,70,0.22),inset_0_1px_0_rgba(255,255,255,0.4)]"
        />
      )}

      {/* Resident location: the pin from the resident's device, not yours */}
      {coords && (
        <div className="space-y-2.5">
          <div className={`${INSET_PANEL_CLASS} flex flex-col gap-1 px-3 py-2 font-mono text-xs text-slate-700 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2`}>
            <span className="font-sans font-semibold text-slate-500">Resident location</span>
            <span className="break-all">{coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</span>
            <span className="font-sans text-slate-400">
              Updated {timeAgo(emergency.updated_at ?? emergency.created_at)}
            </span>
          </div>
          <CopyMapLink lat={coords.lat} lng={coords.lng} />
        </div>
      )}

      {/* Notes and resolve. Keyed by id so each emergency gets its own draft. */}
      <NotesPanel key={emergency.id} emergencyId={emergency.id} onResolve={onResolve} />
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
        className={`${SECONDARY_BUTTON_CLASS} w-full`}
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

/* --------------------------------- Standby list ----------------------------- */

function StandbyList({
  items,
  busyId,
  onClaim,
  onRefresh,
}: {
  items: EmergencyRow[];
  busyId: number | null;
  onClaim: (id: number) => void;
  onRefresh: () => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xs font-extrabold uppercase tracking-[0.12em] text-slate-500">
          On standby ({items.length})
        </h2>
        <button
          type="button"
          onClick={onRefresh}
          className={`${SECONDARY_BUTTON_CLASS} px-3 py-2.5 text-xs`}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {items.length === 0 ? (
        <div className={`${INSET_PANEL_CLASS} border-dashed px-5 py-10 text-center text-sm leading-relaxed text-slate-500 sm:px-6 sm:py-12`}>
          No emergencies on standby right now.
        </div>
      ) : (
        items.map((item) => (
          <article key={item.id} className={`${RAISED_PANEL_CLASS} space-y-3 border-l-4 border-l-red-600 p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full border border-red-800 bg-linear-to-b from-[#f05b5b] to-[#a92323] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-[0_2px_4px_rgba(169,35,35,0.25),inset_0_1px_0_rgba(255,255,255,0.35)]">
                {item.category}
              </span>
              <span className="text-xs text-slate-500">
                #{item.id} · {timeAgo(item.created_at)}
              </span>
            </div>

            <p className="break-words text-sm leading-relaxed text-slate-700">
              {item.resident_description || 'No description provided.'}
            </p>

            {item.photo_emergency && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.photo_emergency} alt="Emergency photo" className="aspect-[16/9] max-h-72 w-full rounded-2xl object-cover" />
            )}

            {item.current_latitude != null && item.current_longitude != null && (
              <div className={`${INSET_PANEL_CLASS} flex flex-col gap-1 px-3 py-2 font-mono text-xs text-slate-700 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2`}>
                <span className="font-sans font-semibold text-slate-500">Location</span>
                <span className="break-all">{item.current_latitude.toFixed(5)}, {item.current_longitude.toFixed(5)}</span>
              </div>
            )}

            <button
              onClick={() => onClaim(item.id)}
              disabled={busyId === item.id}
              className={`${GREEN_BUTTON_CLASS} w-full`}
            >
              {busyId === item.id ? 'Claiming…' : 'Claim emergency'}
            </button>
          </article>
        ))
      )}
    </section>
  );
}