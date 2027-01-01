'use client';

// Responder home screen.
// - No incident: one screen with two tabs. "Not claimed": claim to become lead, who talks to the
//   resident. "Claimed": join as backup, who shares location with the team only.
// - On an incident: that incident's card replaces the tabs.
// Alerts, location, alarm test and log out live in the settings sheet (gear icon).

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Settings } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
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
import { channelForCategory, soundForChannel } from '@/lib/push/channels';
import NotesPanel from '@/components/call/notes-panel';
import StepBackDialog from '@/components/responder-comps/step-back-dialog';
import ResponderLocationShare from '@/components/responder-comps/responder-location';
import TeamLocationShare, { type TeamSnapshot } from '@/components/responder-comps/team-location-share';
import { haversineMeters } from '@/lib/haverSine';
import IosLocationNotice from '@/components/responder-comps/ios-notify';
import NativePush from '@/components/responder-comps/native-push';
import NativeGps from '@/components/responder-comps/native-gps';
import ResponderSettings, { SOUND_KEY } from '@/components/responder-comps/responder-settings';
import EmergencyPopup from '@/components/responder-comps/emergency-popup';
import RingerWarning from '@/components/responder-comps/ring-warning';

type Banner = { type: 'success' | 'error'; text: string } | null;
type ResolveResult = { success: true } | { success: false; error: string };
type Dashboard = { standby: EmergencyRow[]; assistable: EmergencyRow[]; mine: MyIncident | null };
type Tab = 'standby' | 'claimed';

const VIBRATION_PATTERN = [250, 100, 250, 100, 250, 400, 700, 150, 700];
const callKey = (id: number) => `responder-call-${id}`;

// How often to reload the lists while the app is open, as a safety net if live updates are missed.
const REFRESH_INTERVAL_MS = 30_000;

// The alarm for an incident's category: the same sound as its Android channel. Falls back to fire.
function alarmSoundFor(category?: string | null) {
  const channelId = channelForCategory(category);
  return `/sounds/${soundForChannel(channelId) ?? 'fire_alarm'}.mp3`;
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
  const [openingCall, setOpeningCall] = useState(false);
  const [tab, setTab] = useState<Tab>('standby');
  const [settingsOpen, setSettingsOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mineIdRef = useRef<number | null>(null);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabSet = useRef(false);

  const { standby, assistable, mine } = data;
  const mineId = mine?.emergency.id ?? null;
  const mineRole = mine?.role ?? null;

  const load = useCallback(async () => {
    try {
      const res = await getResponderDashboard();
      if (res.success) {
        sessionStorage.removeItem('dashboard-reloaded');
        setData({ standby: res.standby, assistable: res.assistable, mine: res.mine });
      } else {
        setBanner({ type: 'error', text: res.error });
      }
    } catch (err) {
      console.warn('[responder-dashboard] load failed', err);
      // Reload only when the open app is stale after a deploy (its server calls no longer exist).
      // A slow or failed connection just retries on the next change or the next 30-second refresh.
      const stale = err instanceof Error && /server action/i.test(err.message);
      if (stale && !sessionStorage.getItem('dashboard-reloaded')) {
        sessionStorage.setItem('dashboard-reloaded', '1');
        window.location.reload();
        return;
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const scheduleLoad = useCallback(() => {
    if (refetchTimer.current) clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(load, 250);
  }, [load]);

  useEffect(() => {
    mineIdRef.current = mineId;
  }, [mineId]);

  // Prepare the alarm player and load the dashboard. The sound is set per incident.
  useEffect(() => {
    const el = new Audio();
    el.preload = 'auto';
    audioRef.current = el;
    load();
    return () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [load]);

  // Open on whichever list has work: "Not claimed" first, otherwise "Claimed". Only on first load.
  useEffect(() => {
    if (loading || tabSet.current) return;
    tabSet.current = true;
    setTab(standby.length === 0 && assistable.length > 0 ? 'claimed' : 'standby');
  }, [loading, standby.length, assistable.length]);

  // This device's own position, read only while the lists are showing. It is used just to show
  // "how far am I" on each card. Nothing is sent to the server.
  const [here, setHere] = useState<{ lat: number; lng: number; ts: number } | null>(null);
  const onLists = mine === null;
  useEffect(() => {
    if (!onLists || !navigator.geolocation) return;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.geolocation.getCurrentPosition(
        (pos) => setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude, ts: Date.now() }),
        () => {},
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    };
    read();
    const timer = setInterval(read, 60000);
    return () => clearInterval(timer);
  }, [onLists]);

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
  // Also reloads when the app returns to the foreground and every 30 seconds, because phones
  // pause the live connection while the screen is off or the app is idle.
  useEffect(() => {
    const refresh = () => scheduleLoad();

    const channel = supabase
      .channel('responder-dashboard')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_req' },
        (payload: any) => {
          const row = payload.new ?? {};
          const currentMineId = mineIdRef.current;

          // New alert: the incident just moved into standby, or a repeat alert touched standby_notified_at.
          if (row.status === 'on-standby') {
            const becameStandby = payload.old?.status !== 'on-standby';
            const repeated =
              payload.eventType === 'UPDATE' &&
              payload.old?.standby_notified_at !== row.standby_notified_at;

            if (becameStandby || repeated) {
              const el = audioRef.current;
              if (el && localStorage.getItem(SOUND_KEY) !== 'off') {
                el.src = alarmSoundFor(row.category);
                el.currentTime = 0;
                el.play().catch(() => {});
              }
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

          refresh();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tbl_emergency_responders' },
        () => refresh()
      )
      .subscribe((status, err) => {
        // Reload once the channel is live, to catch anything sent while it was connecting.
        if (status === 'SUBSCRIBED') refresh();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[responder-dashboard] realtime', status, err);
        }
      });

    // Safety net: reload when the app comes back to the foreground, and on a timer.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refresh);
    const poll = setInterval(refresh, REFRESH_INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refresh);
      clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [supabase, scheduleLoad]);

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

  // The confirmation is handled by StepBackDialog, so this only runs after the user confirms.
  const handleAbort = async (id: number) => {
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
    <div className="fixed inset-0 flex flex-col overflow-y-auto overscroll-contain bg-slate-100 text-slate-900">
      <header className="flex items-center justify-between bg-slate-900 px-5 pb-5 pt-6 text-white">
        <div>
          <p className="text-xs text-slate-400">Barangay Greater Lagro</p>
          <h1 className="text-xl font-extrabold">Responder</h1>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Settings"
          className="grid h-10 w-10 place-items-center rounded-xl border border-white/20 text-white"
        >
          <Settings size={20} />
        </button>
      </header>

      <main className="space-y-5 p-4">
        {/* Background GPS runs only while this responder is on an incident. */}
        <NativeGps active={mine !== null} />
        <NativePush />
        <IosLocationNotice />
        <EmergencyPopup />
        <RingerWarning />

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
            key={mine.emergency.id}
            incident={mine}
            details={details}
            busy={busyId === mine.emergency.id}
            onResolve={handleResolve}
            onAbort={handleAbort}
            onJoinCall={() => handleJoinCall(mine.emergency.id)}
          />
        ) : (
          <section className="space-y-4">
            <ListTabs
              tab={tab}
              standbyCount={standby.length}
              claimedCount={assistable.length}
              onChange={setTab}
            />
            {tab === 'standby' ? (
              <IncidentList
                hint="Claim it to take the lead. You talk to the resident on the call."
                empty="No emergencies waiting right now."
                items={standby}
                here={here}
                actionLabel="Claim"
                accent="red"
                busyId={busyId}
                onAction={handleClaim}
              />
            ) : (
              <IncidentList
                hint="A lead is already on the call. Join to help as a backup."
                empty="No claimed emergencies right now."
                items={assistable}
                here={here}
                actionLabel="Join as backup"
                accent="sky"
                busyId={busyId}
                onAction={handleClaim}
              />
            )}
          </section>
        )}
      </main>

      <ResponderSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

/* ------------------------------ Tabs ------------------------------ */

function ListTabs({
  tab,
  standbyCount,
  claimedCount,
  onChange,
}: {
  tab: Tab;
  standbyCount: number;
  claimedCount: number;
  onChange: (tab: Tab) => void;
}) {
  const tabClass = (active: boolean) =>
    `flex-1 rounded-xl py-2.5 text-sm font-bold transition ${
      active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
    }`;

  const pill = (count: number, tone: string) => (
    <span
      className={`ml-1.5 rounded-full px-2 py-0.5 text-xs font-bold ${
        count > 0 ? tone : 'bg-slate-200 text-slate-600'
      }`}
    >
      {count}
    </span>
  );

  return (
    <div role="tablist" className="flex gap-1 rounded-2xl bg-slate-200 p-1">
      <button
        role="tab"
        aria-selected={tab === 'standby'}
        type="button"
        onClick={() => onChange('standby')}
        className={tabClass(tab === 'standby')}
      >
        Not claimed
        {pill(standbyCount, 'bg-red-600 text-white')}
      </button>
      <button
        role="tab"
        aria-selected={tab === 'claimed'}
        type="button"
        onClick={() => onChange('claimed')}
        className={tabClass(tab === 'claimed')}
      >
        Claimed
        {pill(claimedCount, 'bg-sky-600 text-white')}
      </button>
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
  const [team, setTeam] = useState<TeamSnapshot>({ me: null, positions: {} });
  const [confirmingStepBack, setConfirmingStepBack] = useState(false);

  return (
    <>
      {/* Both roles share GPS with the team. Only the lead shares into the call. */}
      <TeamLocationShare
        key={`team-${emergency.id}`}
        emergencyId={emergency.id}
        myStatus={myStatus}
        incidentLat={lat}
        incidentLng={lng}
        role={isLead ? 'lead' : 'backup'}
        onTeamUpdate={setTeam}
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

        {hasPin && <DistanceRanking pin={{ lat, lng }} team={team} />}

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
          <>
            <button
              type="button"
              onClick={() => setConfirmingStepBack(true)}
              disabled={busy}
              className="w-full rounded-2xl border border-red-200 py-3 text-sm font-bold text-red-700 disabled:opacity-50"
            >
              {busy ? 'Stepping back…' : 'Step back'}
            </button>
            <StepBackDialog
              open={confirmingStepBack}
              busy={busy}
              onCancel={() => setConfirmingStepBack(false)}
              onConfirm={() => {
                setConfirmingStepBack(false);
                onAbort(emergency.id);
              }}
            />
          </>
        )}
      </section>
    </>
  );
}

/* ------------------------------ Distance ranking ------------------------------ */

// A fix older than this is treated as missing.
const FRESH_MS = 2 * 60 * 1000;

function formatDistance(meters: number) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

// Ranks the responders on this incident (lead and backups) by distance to the resident's pin.
// Uses only the fixes the team already receives during the incident. Nothing extra is sent.
function DistanceRanking({ pin, team }: { pin: { lat: number; lng: number }; team: TeamSnapshot }) {
  const now = Date.now();
  const me = team.me && now - team.me.ts < FRESH_MS ? team.me : null;
  const others = Object.values(team.positions).filter((f) => now - f.ts < FRESH_MS);

  if (!me) {
    return (
      <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
        Getting your location to work out the distance…
      </p>
    );
  }

  const myDistance = haversineMeters(me, pin);

  if (others.length === 0) {
    return (
      <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
        You are {formatDistance(myDistance)} from the resident. Waiting for teammates to share their location.
      </p>
    );
  }

  const closerCount = others.filter((f) => haversineMeters(f, pin) < myDistance).length;

  if (closerCount === 0) {
    return (
      <p className="rounded-2xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
        You are the closest responder, {formatDistance(myDistance)} from the resident.
      </p>
    );
  }

  return (
    <p className="rounded-2xl bg-sky-50 p-4 text-sm text-sky-900">
      You are {formatDistance(myDistance)} from the resident. {closerCount}{' '}
      {closerCount === 1 ? 'teammate is' : 'teammates are'} closer.
    </p>
  );
}

/* ------------------------------ Lists ------------------------------ */

function IncidentList({
  hint,
  empty,
  items,
  here,
  actionLabel,
  accent,
  busyId,
  onAction,
}: {
  hint: string;
  empty: string;
  items: EmergencyRow[];
  here: { lat: number; lng: number } | null;
  actionLabel: string;
  accent: 'red' | 'sky';
  busyId: number | null;
  onAction: (id: number) => void;
}) {
  const border = accent === 'red' ? 'border-red-500' : 'border-sky-500';
  const button = accent === 'red' ? 'bg-red-600' : 'bg-sky-600';

  return (
    <div className="space-y-3">
      <p className="px-1 text-xs text-slate-500">{hint}</p>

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
            {here && item.current_latitude != null && item.current_longitude != null && (
              <p className="text-xs font-semibold text-slate-600">
                {formatDistance(
                  haversineMeters(here, { lat: item.current_latitude, lng: item.current_longitude })
                )}{' '}
                from the resident
              </p>
            )}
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
    </div>
  );
}

function ClipPlayer({ src }: { src: string }) {
  return (
    <video src={src} controls playsInline preload="metadata" className="max-h-64 w-full rounded-2xl bg-black" />
  );
}