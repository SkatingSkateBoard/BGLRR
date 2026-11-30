'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

const MIN_ROUTE_DISTANCE_M = 30; // closer than this, GPS error is bigger than the gap
const DEST_MOVED_HINT_M = 50; // warn when the resident has moved this far from the route's end
const PROGRESS_LOOKAHEAD = 200; // how many route points ahead we check for progress

type TokenResult = { token: string; serverUrl: string } | { error: string };

export type RouteResult =
  | { success: true; coords: [number, number][]; distanceM: number }
  | { success: false; error: string };

type RouteState = {
  coords: [number, number][]; // the full route as calculated
  to: LatLng; // where the route ends
  indirect: boolean;
};

type Props = {
  role: Role;
  emergencyId: number;
  roomKey: string; // e.g. "emergency-42", used as tracking:<roomKey>
  supabase: SupabaseClient;
  fetchToken: () => Promise<TokenResult>; // called on Join and Rejoin, never on page open
  autoJoin?: boolean; // true when opened from the dashboard's Join button
  onJoined?: () => void; // lets the page remember that this device joined
  onMyFix?: (fix: LatLng) => void;
  notesSlot?: ReactNode;
  otherFallback?: LatLng | null;
  callPanel?: ReactNode;
  fetchRoute?: (from: LatLng, to: LatLng) => Promise<RouteResult>;
  showOperatorChip?: boolean; // show "Operator not in call" even before the operator reports in
  status?: string | null; // the request's status, shown as a pill in the header
};

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  'on-standby': { label: 'On standby', cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  active: { label: 'Active', cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  resolving: { label: 'Responder assigned', cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' },
  resolved: { label: 'Resolved', cls: 'border-slate-500/40 bg-slate-500/15 text-slate-300' },
};

function StatusPill({ status }: { status: string }) {
  const s = STATUS_STYLE[status] ?? {
    label: status,
    cls: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
  };
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${s.cls}`}>
      {s.label}
    </span>
  );
}

function haversineMeters(a: LatLng, b: LatLng) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const toLatLng = ([lat, lng]: [number, number]): LatLng => ({ lat, lng });

export default function CallShell({
  role,
  emergencyId,
  roomKey,
  supabase,
  fetchToken,
  autoJoin = false,
  onJoined,
  onMyFix,
  notesSlot,
  otherFallback = null,
  callPanel,
  fetchRoute,
  showOperatorChip = false,
  status = null,
}: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [everJoined, setEverJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [panel, setPanel] = useState<0 | 1>(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Route state. One calculation per tap. Progress is tracked locally, with no extra requests.
  const [routeState, setRouteState] = useState<RouteState | null>(null);
  const [progress, setProgress] = useState(0); // index of the next route point still ahead
  const progressRef = useRef(0); // mirrors `progress` so it only ever moves forward
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [arrivedNotice, setArrivedNotice] = useState(false);

  // Location and call status run from the moment the screen opens, joined or not.
  const { mine, theirs, otherInCall, operatorInCall } = useLiveLocations(
    supabase,
    roomKey,
    role,
    joined
  );

  useEffect(() => {
    if (mine && onMyFix) onMyFix(mine);
  }, [mine, onMyFix]);

  // The other person's pin: live location if we have it, otherwise the saved fallback.
  const destination = theirs ?? otherFallback;
  const otherLabel = role === 'resident' ? 'Responder' : 'Resident';

  // The operator chip shows when the operator is in the call, or when this page says it should always show.
  const showOperator = operatorInCall || showOperatorChip;

  // Advance progress only forward, checking a window of points ahead of where we already are.
  useEffect(() => {
    if (!routeState || !mine) return;
    const pts = routeState.coords;
    const end = Math.min(pts.length - 1, progressRef.current + PROGRESS_LOOKAHEAD);

    let best = progressRef.current;
    let bestD = haversineMeters(mine, toLatLng(pts[best]));
    for (let i = best + 1; i <= end; i++) {
      const d = haversineMeters(mine, toLatLng(pts[i]));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }

    if (best !== progressRef.current) {
      progressRef.current = best;
      setProgress(best);
    }
  }, [mine, routeState]);

  // What's left of the route: from the responder's pin through the points still ahead.
  const remaining = useMemo(() => {
    if (!routeState || !mine) return null;
    const line: [number, number][] = [
      [mine.lat, mine.lng],
      ...routeState.coords.slice(progress),
    ];
    let meters = 0;
    for (let i = 1; i < line.length; i++) {
      meters += haversineMeters(toLatLng(line[i - 1]), toLatLng(line[i]));
    }
    return { line, meters };
  }, [routeState, mine, progress]);

  // Straight-line distance to the other person. Used for arrival and the too-close check.
  const straightM = mine && destination ? haversineMeters(mine, destination) : null;
  const arrived = straightM !== null && straightM < MIN_ROUTE_DISTANCE_M;

  // Arrival removes the route automatically, so no old line stays on the map.
  useEffect(() => {
    if (arrived && routeState) {
      progressRef.current = 0;
      setProgress(0);
      setRouteState(null);
      setArrivedNotice(true);
    }
  }, [arrived, routeState]);

  const destMoved =
    routeState !== null && destination !== null
      ? haversineMeters(destination, routeState.to) >= DEST_MOVED_HINT_M
      : false;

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
    onJoined?.();
  };

  // Auto-join once when opened from the Join button. Never on a plain page open.
  const autoJoinedRef = useRef(false);
  useEffect(() => {
    if (autoJoin && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      join();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoJoin]);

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

  // One calculation per tap. Recalculate replaces the route and resets progress.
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

    const apart = haversineMeters(mine, destination);
    if (apart < MIN_ROUTE_DISTANCE_M) {
      setRouteState(null);
      progressRef.current = 0;
      setProgress(0);
      setRouteError("You're already at the resident's location.");
      return;
    }

    setRouting(true);
    setRouteError(null);
    setArrivedNotice(false);
    const res = await fetchRoute(mine, destination);
    setRouting(false);

    if (!res.success) {
      setRouteError(res.error);
      return;
    }

    // A route far longer than the straight distance usually means a bad road match or a detour.
    const indirect = res.distanceM > apart * 2.5 && res.distanceM - apart > 300;

    progressRef.current = 0;
    setProgress(0);
    setRouteState({ coords: res.coords, to: destination, indirect });
  };

  const clearRoute = () => {
    progressRef.current = 0;
    setProgress(0);
    setRouteState(null);
    setRouteError(null);
    setArrivedNotice(false);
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
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">
            Emergency #{emergencyId}
          </p>
          {status && <StatusPill status={status} />}
        </div>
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
            callPanel ?? (
              <DefaultCallPanel
                role={role}
                operatorInCall={operatorInCall}
                showOperator={showOperator}
              />
            )
          ) : (
            <JoinView
              joining={joining}
              joinError={joinError}
              everJoined={everJoined}
              onJoin={join}
              otherLabel={otherLabel}
              otherInCall={otherInCall}
              operatorInCall={operatorInCall}
              showOperator={showOperator}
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
            hasRoute={routeState !== null}
            routeLine={remaining?.line ?? null}
            routeKey={routeState}
            remainingM={remaining?.meters ?? null}
            arrivedNotice={arrivedNotice}
            destMoved={destMoved}
            indirect={routeState?.indirect ?? false}
            routing={routing}
            routeError={routeError}
            onRoute={requestRoute}
            onClear={clearRoute}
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

/** Shown whenever this device is not in the LiveKit call. */
function JoinView({
  joining,
  joinError,
  everJoined,
  onJoin,
  otherLabel,
  otherInCall,
  operatorInCall,
  showOperator,
  myLocating,
}: {
  joining: boolean;
  joinError: string | null;
  everJoined: boolean;
  onJoin: () => void;
  otherLabel: string;
  otherInCall: boolean;
  operatorInCall: boolean;
  showOperator: boolean;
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
        {showOperator && (
          <Chip ok={operatorInCall} label={operatorInCall ? 'Operator in call' : 'Operator not in call'} />
        )}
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

function DefaultCallPanel({
  role,
  operatorInCall,
  showOperator,
}: {
  role: Role;
  operatorInCall: boolean;
  showOperator: boolean;
}) {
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

      <div className="flex flex-wrap justify-center gap-2 text-xs">
        <Chip ok={otherInCall} label={otherInCall ? `${otherLabel} in call` : `${otherLabel} not in call`} />
        {showOperator && (
          <Chip ok={operatorInCall} label={operatorInCall ? 'Operator in call' : 'Operator not in call'} />
        )}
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
  hasRoute,
  routeLine,
  routeKey,
  remainingM,
  arrivedNotice,
  destMoved,
  indirect,
  routing,
  routeError,
  onRoute,
  onClear,
}: {
  role: Role;
  mine: LatLng | null;
  theirs: LatLng | null;
  notesSlot?: ReactNode;
  canRoute: boolean;
  hasRoute: boolean;
  routeLine: [number, number][] | null;
  routeKey: unknown;
  remainingM: number | null;
  arrivedNotice: boolean;
  destMoved: boolean;
  indirect: boolean;
  routing: boolean;
  routeError: string | null;
  onRoute: () => void;
  onClear: () => void;
}) {
  // Map each pin to its role. `mine` is this device, `theirs` is the other side.
  const resident = role === 'resident' ? mine : theirs;
  const responder = role === 'responder' ? mine : theirs;

  return (
    <div className="flex flex-col gap-4 p-4">
      <CallMap resident={resident} responder={responder} route={routeLine} routeKey={routeKey} />

      {!mine && (
        <p className="text-center text-xs text-amber-300">
          Fetching your location… keep this screen open.
        </p>
      )}

      {canRoute && (
        <div className="space-y-2 rounded-2xl bg-slate-800 p-3">
          <div className="flex gap-2">
            <button
              onClick={onRoute}
              disabled={routing}
              className="flex-1 rounded-xl bg-white py-2.5 text-xs font-bold text-slate-900 disabled:opacity-60"
            >
              {routing ? 'Calculating…' : hasRoute ? 'Recalculate route' : 'Route to resident'}
            </button>
            {hasRoute && (
              <button
                onClick={onClear}
                className="rounded-xl border border-slate-600 px-3 text-xs font-bold text-slate-200"
              >
                Clear
              </button>
            )}
          </div>

          {arrivedNotice && (
            <p className="text-xs text-emerald-300">You've reached the resident's location. Route cleared.</p>
          )}
          {hasRoute && remainingM !== null && (
            <p className="text-xs text-slate-200">{formatDistance(remainingM)} remaining</p>
          )}
          {destMoved && (
            <p className="text-[11px] text-amber-300">
              The resident has moved. Tap Recalculate for an updated route.
            </p>
          )}
          {indirect && (
            <p className="text-[11px] text-amber-300">
              This route is much longer than the straight distance. Check the map before following it.
            </p>
          )}
          {hasRoute && <p className="text-[10px] text-slate-500">Routing by openrouteservice (HeiGIT)</p>}
          {routeError && <p className="text-xs text-red-300">{routeError}</p>}
        </div>
      )}

      {notesSlot}
    </div>
  );
}