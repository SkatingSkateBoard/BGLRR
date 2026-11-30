'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';
import { useLiveLocations, type LatLng, type Role } from '@/app/hooks/useLiveLocation';

// The map is client-only because Leaflet needs `window`.
const CallMap = dynamic(() => import('@/components/call/call-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-2xl bg-slate-800 text-xs text-slate-400">
      Loading map…
    </div>
  ),
});

const LOCATION_STALE_MS = 10000;

type TokenResult = { token: string; serverUrl: string } | { error: string };

export type RouteResult =
  | { success: true; coords: [number, number][]; distanceM: number }
  | { success: false; error: string };

type Props = {
  role: Role;
  emergencyId: number;
  roomKey: string; // e.g. "emergency-42", used as tracking:<roomKey>
  supabase: SupabaseClient;
  fetchToken: () => Promise<TokenResult>; // called on Join and Rejoin, never on page open
  onMyFix?: (fix: LatLng) => void;
  notesSlot?: ReactNode;
  otherFallback?: LatLng | null;
  callPanel?: ReactNode;
  fetchRoute?: (from: LatLng, to: LatLng) => Promise<RouteResult>;
  autoJoin?: boolean; // true when the page was opened from the dashboard's Join button
  onJoined?: () => void; // lets the page remember that this device joined
};

export default function CallShell({
  role,
  emergencyId,
  roomKey,
  supabase,
  fetchToken,
  onMyFix,
  notesSlot,
  otherFallback = null,
  callPanel,
  fetchRoute,
  autoJoin,
  onJoined
}: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [everJoined, setEverJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [panel, setPanel] = useState<0 | 1>(0);
  const [now, setNow] = useState(() => Date.now());
  const scrollerRef = useRef<HTMLDivElement>(null);

  const [route, setRoute] = useState<[number, number][] | null>(null);
  const [routeDistance, setRouteDistance] = useState<number | null>(null);
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Location and call status run from the moment the screen opens, joined or not.
  const { mine, theirs, theirsAt, otherInCall } = useLiveLocations(supabase, roomKey, role, joined);

  useEffect(() => {
    if (mine && onMyFix) onMyFix(mine);
  }, [mine, onMyFix]);

  // Re-check staleness every 2 seconds so the chip turns off without new messages.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(t);
  }, []);
  const otherLocating = theirsAt !== null && now - theirsAt < LOCATION_STALE_MS;

  // The other person's pin: live location if we have it, otherwise the saved fallback.
  const destination = theirs ?? otherFallback;
  const otherLabel = role === 'resident' ? 'Responder' : 'Resident';

  const join = async () => {
    setJoining(true);
    setJoinError(null);
    const res = await fetchToken();
    setJoining(false);
    if ('error' in res) {
      setJoinError(res.error);
      return;
    }
    setToken(res.token);
    setServerUrl(res.serverUrl);
    setEverJoined(true);
    setJoined(true);
  };

  const autoJoinedRef = useRef(false);
useEffect(() => {
  if (autoJoin && !autoJoinedRef.current) {
    autoJoinedRef.current = true;
    join();
  }
}, [autoJoin])

  const goTo = (i: 0 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
    setPanel(i);
  };

  // Keeps the active tab in sync when the user swipes instead of tapping.
  const onScroll = () => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth === 0) return;
    setPanel(Math.round(el.scrollLeft / el.clientWidth) === 1 ? 1 : 0);
  };

  const requestRoute = async () => {
    if (!fetchRoute) return;
    if (!mine) {
      setRouteError('Waiting for your GPS fix.');
      return;
    }
    if (!destination) {
      setRouteError("Waiting for the resident's location.");
      return;
    }

    setRouting(true);
    setRouteError(null);
    const res = await fetchRoute(mine, destination);
    setRouting(false);

    if (res.success) {
      setRoute(res.coords);
      setRouteDistance(res.distanceM);
    } else {
      setRouteError(res.error);
    }
  };

  const clearRoute = () => {
    setRoute(null);
    setRouteDistance(null);
    setRouteError(null);
  };

  return (
    <LiveKitRoom
      token={token ?? ''}
      serverUrl={serverUrl ?? ''}
      connect={joined}
      audio
      video={false}
      // Dropped out of the call. Show Rejoin, never a dead end.
      onDisconnected={() => {
        setJoined(false);
        setToken(null);
      }}
      className="flex h-dvh flex-col bg-gradient-to-b from-slate-900 to-slate-800 text-white"
    >
      <RoomAudioRenderer />

      <nav className="flex items-center justify-between px-5 pb-2 pt-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">
          Live · Emergency #{emergencyId}
        </p>
        <div className="flex gap-2">
          <TabButton active={panel === 0} onClick={() => goTo(0)}>Call</TabButton>
          <TabButton active={panel === 1} onClick={() => goTo(1)}>Map</TabButton>
        </div>
      </nav>

      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="flex flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden"
      >
        <section className="w-full shrink-0 snap-start overflow-y-auto">
          {joined ? (
            callPanel ?? <DefaultCallPanel role={role} otherLocating={otherLocating} />
          ) : (
            <JoinView
              joining={joining}
              joinError={joinError}
              everJoined={everJoined}
              onJoin={join}
              otherLabel={otherLabel}
              otherInCall={otherInCall}
              otherLocating={otherLocating}
              myLocating={mine !== null}
            />
          )}
        </section>

        <section className="w-full shrink-0 snap-start overflow-y-auto">
          <MapPanel
            role={role}
            mine={mine}
            theirs={destination}
            notesSlot={notesSlot}
            canRoute={!!fetchRoute}
            route={route}
            routeDistance={routeDistance}
            routing={routing}
            routeError={routeError}
            onRoute={requestRoute}
            onClearRoute={clearRoute}
          />
        </section>
      </div>
    </LiveKitRoom>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
        active ? 'bg-white text-slate-900' : 'bg-slate-700 text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

/** Shown whenever this device is not in the LiveKit call. Shows status and the Join or Rejoin button. */
function JoinView({
  joining,
  joinError,
  everJoined,
  onJoin,
  otherLabel,
  otherInCall,
  otherLocating,
  myLocating,
}: {
  joining: boolean;
  joinError: string | null;
  everJoined: boolean;
  onJoin: () => void;
  otherLabel: string;
  otherInCall: boolean;
  otherLocating: boolean;
  myLocating: boolean;
}) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-5 px-6 py-10 text-center">
      <p className="text-xs font-bold uppercase tracking-widest text-amber-300">
        {everJoined ? 'Disconnected' : 'Not connected'}
      </p>
      <h2 className="text-xl font-bold">
        {everJoined ? 'You are no longer on the call' : 'Join the call'}
      </h2>
      <p className="max-w-xs text-sm text-slate-300">
        Keep this screen open. Your location keeps sharing while it stays open.
      </p>

      <div className="flex flex-wrap justify-center gap-2 text-xs">
        <Chip ok={otherInCall} label={otherInCall ? `${otherLabel} in call` : `${otherLabel} not in call`} />
        <Chip
          ok={otherLocating}
          label={otherLocating ? `${otherLabel} location live` : `${otherLabel} location stale`}
        />
        <Chip ok={myLocating} label={myLocating ? 'Your GPS live' : 'Your GPS waiting'} />
      </div>

      <button
        onClick={onJoin}
        disabled={joining}
        className="w-full max-w-xs rounded-2xl bg-white px-4 py-3.5 text-sm font-bold text-slate-900 disabled:opacity-60"
      >
        {joining ? 'Connecting…' : everJoined ? 'Rejoin call' : 'Join call'}
      </button>
      {joinError && <p className="text-xs text-red-300">{joinError}</p>}
    </div>
  );
}

function DefaultCallPanel({ role, otherLocating }: { role: Role; otherLocating: boolean }) {
  const room = useRoomContext();
  const state = useConnectionState();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();

  const otherLabel = role === 'resident' ? 'Responder' : 'Resident';
  const otherPrefix = role === 'resident' ? 'Responder-' : 'Resident-';
  const otherInCall = participants.some((p) => p.identity.startsWith(otherPrefix));

  const connected = state === ConnectionState.Connected;
  const micOn = localParticipant.isMicrophoneEnabled;

  return (
    <div className="flex min-h-full flex-col items-center gap-6 px-6 py-10 text-center">
      <h2 className="text-xl font-bold">{connected ? 'Connected' : 'Connecting…'}</h2>

      <div className="flex gap-2 text-xs">
        <Chip ok={otherInCall} label={otherInCall ? `${otherLabel} in call` : `${otherLabel} not in call`} />
        <Chip
          ok={otherLocating}
          label={otherLocating ? `${otherLabel} location live` : `${otherLabel} location stale`}
        />
      </div>

      <div className="flex gap-4">
        <button
          onClick={() => localParticipant.setMicrophoneEnabled(!micOn)}
          aria-pressed={!micOn}
          className={`h-16 w-16 rounded-full text-xs font-bold ${
            micOn ? 'bg-slate-700 text-white' : 'bg-white text-slate-900'
          }`}
        >
          {micOn ? 'Mute' : 'Unmute'}
        </button>
        <button
          onClick={() => room.disconnect()}
          className="h-16 w-16 rounded-full bg-red-600 text-xs font-bold text-white"
        >
          End
        </button>
      </div>

      <p className="max-w-xs text-xs text-slate-400">
        Keep this screen open while you are on the call, so your location keeps sharing.
      </p>
    </div>
  );
}

function Chip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`rounded-full border px-3 py-1 font-medium ${
        ok ? 'border-emerald-500/40 text-emerald-300' : 'border-slate-600 text-slate-400'
      }`}
    >
      {label}
    </span>
  );
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

function MapPanel({
  role,
  mine,
  theirs,
  notesSlot,
  canRoute,
  route,
  routeDistance,
  routing,
  routeError,
  onRoute,
  onClearRoute,
  
}: {
  role: Role;
  mine: LatLng | null;
  theirs: LatLng | null;
  notesSlot?: ReactNode;
  canRoute: boolean;
  route: [number, number][] | null;
  routeDistance: number | null;
  routing: boolean;
  routeError: string | null;
  onRoute: () => void;
  onClearRoute: () => void;
}) {
  // Map each pin to its role. `mine` is this device, `theirs` is the other side.
  const resident = role === 'resident' ? mine : theirs;
  const responder = role === 'responder' ? mine : theirs;

  return (
    <div className="flex flex-col gap-4 p-4">
      <CallMap resident={resident} responder={responder} route={route} />

      {!mine && (
        <p className="text-center text-xs text-amber-300">
          Fetching your location… keep this screen open.
        </p>
      )}

      {canRoute && (
        <div className="space-y-2 rounded-2xl bg-slate-800 p-3">
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={onRoute}
              disabled={routing}
              className="flex-1 rounded-xl bg-white py-2.5 text-xs font-bold text-slate-900 disabled:opacity-60"
            >
              {routing ? 'Calculating…' : route ? 'Recalculate route' : 'Route to resident'}
            </button>
            {route && (
              <button
                onClick={onClearRoute}
                className="rounded-xl border border-slate-600 px-3 py-2.5 text-xs font-bold text-slate-200"
              >
                Clear
              </button>
            )}
          </div>

          {route && routeDistance !== null && (
            <p className="text-xs text-slate-300">Route: {formatDistance(routeDistance)}</p>
          )}
          {routeError && <p className="text-xs text-red-300">{routeError}</p>}
        </div>
      )}

      {notesSlot}
    </div>
  );
}