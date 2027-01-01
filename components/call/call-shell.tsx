'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useConnectionState,
  useLocalParticipant,
  useRoomContext,
} from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';
import { Track } from 'livekit-client';
import { useKrispNoiseFilter } from '@livekit/components-react/krisp';
import {
  CheckCircle2,
  Headset,
  Hourglass,
  Loader2,
  Map as MapIcon,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Phone,
  PhoneOff,
  Radio,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useLiveLocations, type LatLng, type Role } from '@/app/hooks/useLiveLocation';
import { getEmergencyTheme } from '@/lib/emergency-theme';

// The map is client-only because Leaflet needs `window`.
const CallMap = dynamic(() => import('@/components/call/call-map'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[55dvh] min-h-72 w-full items-center justify-center rounded-3xl bg-slate-200 text-sm text-slate-600">
      Loading map…
    </div>
  ),
});

const MIN_ROUTE_DISTANCE_M = 30; // closer than this, GPS error is bigger than the gap
const DEST_MOVED_HINT_M = 50; // warn when the other person has moved this far from the route's end
const PROGRESS_LOOKAHEAD = 200; // how many route points ahead we check for progress

type TokenResult = { token: string; serverUrl: string } | { error: string };

export type RouteResult =
  | { success: true; coords: [number, number][]; distanceM: number }
  | { success: false; error: string };

type RouteState = {
  coords: [number, number][];
  to: LatLng;
  indirect: boolean;
};

// Who is connected to the LiveKit room. Every device reads this same value.
export type CallPresence = {
  residentIn: boolean;
  responderIn: boolean;
  operatorIn: boolean;
};

const EMPTY_PRESENCE: CallPresence = { residentIn: false, responderIn: false, operatorIn: false };

const CallPresenceContext = createContext<CallPresence>(EMPTY_PRESENCE);

/** Use inside any call panel to read who is connected. Same answer on every device. */
export function useCallPresence(): CallPresence {
  return useContext(CallPresenceContext);
}

// Resident and responder call screens use the same light visual theme.
const THEMES = {
  resident: {
    shell: 'flex h-dvh flex-col bg-[#eaf0f7] text-[#202733]',
    eyebrow: 'text-[#b52626]',
    pill: 'border-[#cf6a0c]/40 bg-[#fff1e0] text-[#b35708]',
    tabOn: 'bg-[#147d78] text-white shadow-md',
    tabOff: 'bg-white text-[#52606f]',
    surface: 'rounded-3xl bg-white shadow-lg shadow-slate-900/10',
    muted: 'text-[#566477]',
    iconBox: 'bg-[#14a186]/10 text-[#0d8369]',
    chipOn: 'border-[#14a186]/40 bg-[#14a186]/10 text-[#0d8369]',
    chipOff: 'border-zinc-300 bg-white text-zinc-600',
    primary: 'bg-[#0f6b66] text-white shadow-lg shadow-teal-900/25 hover:bg-[#0b5551] active:scale-[0.98]',
    error: 'text-[#b42318]',
    notice: 'text-[#0d8369]',
    warn: 'text-[#b35708]',
  },
  responder: {
    shell: 'flex h-dvh flex-col bg-[#eaf0f7] text-[#202733]',
    eyebrow: 'text-[#b52626]',
    pill: 'border-[#cf6a0c]/40 bg-[#fff1e0] text-[#b35708]',
    tabOn: 'bg-[#147d78] text-white shadow-md',
    tabOff: 'bg-white text-[#52606f]',
    surface: 'rounded-3xl bg-white shadow-lg shadow-slate-900/10',
    muted: 'text-[#566477]',
    iconBox: 'bg-[#14a186]/10 text-[#0d8369]',
    chipOn: 'border-[#14a186]/40 bg-[#14a186]/10 text-[#0d8369]',
    chipOff: 'border-zinc-300 bg-white text-zinc-600',
    primary: 'bg-[#0f6b66] text-white shadow-lg shadow-teal-900/25 hover:bg-[#0b5551] active:scale-[0.98]',
    error: 'text-[#b42318]',
    notice: 'text-[#0d8369]',
    warn: 'text-[#b35708]',
  },
};

type Theme = (typeof THEMES)['resident'];

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending',
  'on-standby': 'On standby',
  active: 'Active',
  resolving: 'Responder assigned',
  resolved: 'Resolved',
};

const STATUS_ICON: Record<string, LucideIcon> = {
  pending: Hourglass,
  'on-standby': Radio,
  active: ShieldCheck,
  resolving: Navigation,
  resolved: CheckCircle2,
};

const STATUS_MESSAGE: Record<string, string> = {
  pending: 'Please wait for an operator to join. Do not hang up.',
  'on-standby': 'Your report has been sent. Please wait for a responder. Do not hang up.',
  active: 'Please wait for a responder to be assigned.',
  resolving: 'A responder has been assigned and is on the way. Please stay on the line.',
  resolved: 'This emergency has been resolved.',
};

type Props = {
  role: Role;
  emergencyId: number;
  roomKey: string; // must match the operator's room id, e.g. "emergency-42"
  supabase: SupabaseClient;
  fetchToken: () => Promise<TokenResult>; // called on Join and Rejoin, never on page open
  preview?: boolean;
  category?: string | null;
  autoJoin?: boolean;
  onJoined?: () => void;
  onMyFix?: (fix: LatLng) => void;
  notesSlot?: ReactNode;
  otherFallback?: LatLng | null;
  callPanel?: ReactNode;
  fetchRoute?: (from: LatLng, to: LatLng) => Promise<RouteResult>;
  showOperatorChip?: boolean;
  status?: string | null;
};

function StatusPill({ status, t }: { status: string; t: Theme }) {
  return (
    <span className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wider ${t.pill}`}>
      {STATUS_LABEL[status] ?? status}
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

// Random key per device, so two tabs on one phone don't overwrite each other.
function newPresenceKey() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export default function CallShell({
  role,
  emergencyId,
  roomKey,
  supabase,
  fetchToken,
  preview = false,
  category,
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
  const t: Theme = THEMES[role === 'resident' ? 'resident' : 'responder'];
  const emergencyTheme = getEmergencyTheme(category);

  const [token, setToken] = useState<string | null>(null);
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [joined, setJoined] = useState(preview);
  const [everJoined, setEverJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (preview) {
      setEverJoined(true);
      setJoined(true);
    }
  }, [preview]);

  const [panel, setPanel] = useState<0 | 1>(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Route state. One calculation per tap. Progress is tracked locally.
  const [routeState, setRouteState] = useState<RouteState | null>(null);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [arrivedNotice, setArrivedNotice] = useState(false);

  // ---- Call presence: one source of truth ----------------------------------
  const [presence, setPresence] = useState<CallPresence>(EMPTY_PRESENCE);
  const [presenceChannel, setPresenceChannel] = useState<RealtimeChannel | null>(null);

  // Subscribed for the life of the screen, joined or not, so every device sees the same state.
  useEffect(() => {
    const channel = supabase.channel(`call-presence:${roomKey}`, {
      config: { presence: { key: newPresenceKey() } },
    });

    const readPresence = () => {
      const state = channel.presenceState<{ role: string }>();
      const roles = new Set<string>();
      for (const metas of Object.values(state)) {
        for (const meta of metas) roles.add(meta.role);
      }
      setPresence({
        residentIn: roles.has('resident'),
        responderIn: roles.has('responder'),
        operatorIn: roles.has('operator'),
      });
    };

    channel
      .on('presence', { event: 'sync' }, readPresence)
      .subscribe((subStatus) => {
        if (subStatus === 'SUBSCRIBED') {
          readPresence();
          setPresenceChannel(channel);
        }
      });

    return () => {
      setPresenceChannel(null);
      supabase.removeChannel(channel);
    };
  }, [supabase, roomKey]);

  // The other side's status, read from the shared presence.
  const otherInCall = role === 'resident' ? presence.responderIn : presence.residentIn;
  const operatorInCall = presence.operatorIn;
  const showOperator = operatorInCall || showOperatorChip;
  const otherLabel = role === 'resident' ? 'Responder' : 'Resident';

  // ---- Location ------------------------------------------------------------
  const { mine, theirs } = useLiveLocations(supabase, roomKey, role, joined);

  useEffect(() => {
    if (mine && onMyFix) onMyFix(mine);
  }, [mine, onMyFix]);

  const destination = theirs ?? otherFallback;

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

  const straightM = mine && destination ? haversineMeters(mine, destination) : null;
  const arrived = straightM !== null && straightM < MIN_ROUTE_DISTANCE_M;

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

  // ---- Join / leave --------------------------------------------------------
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
      setRouteError("Waiting for the other person's location.");
      return;
    }

    const apart = haversineMeters(mine, destination);
    if (apart < MIN_ROUTE_DISTANCE_M) {
      setRouteState(null);
      progressRef.current = 0;
      setProgress(0);
      setRouteError("You're already at the other person's location.");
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
    <CallPresenceContext.Provider value={presence}>
      <LiveKitRoom
        token={token ?? ''}
        serverUrl={serverUrl ?? ''}
        connect={joined && !preview}
        audio
        video={false}
        style={{ background: emergencyTheme.light }}
        onDisconnected={() => {
          setJoined(false);
          setToken(null);
        }}
        className={t.shell}
      >
        <PresenceTracker channel={presenceChannel} role={role} />
        <RoomAudioRenderer />

        <header className="flex flex-wrap items-center justify-between gap-2 px-5 pb-2 pt-6">
          <div className="flex flex-wrap items-center gap-2">
            <p className={`text-sm font-bold uppercase tracking-wider ${t.eyebrow}`}>
              Emergency #{emergencyId}
            </p>
            {status && <StatusPill status={status} t={t} />}
          </div>
          <CallHeaderMetadata roomId={roomKey} />
        </header>

        <div
          ref={scrollerRef}
          onScroll={onScroll}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden"
        >
          <section className="w-full shrink-0 snap-start overflow-y-auto">
            {preview || joined ? (
              callPanel ?? (
                <DefaultCallPanel
                  t={t}
                  role={role}
                  otherInCall={otherInCall}
                  operatorInCall={operatorInCall}
                  showOperator={showOperator}
                />
              )
            ) : (
              <JoinView
                t={t}
                role={role}
                joining={joining}
                joinError={joinError}
                everJoined={everJoined}
                onJoin={join}
                otherLabel={otherLabel}
                otherInCall={otherInCall}
                operatorInCall={operatorInCall}
                showOperator={showOperator}
                myLocating={mine !== null}
                status={status}
              />
            )}
          </section>

          <section className="w-full shrink-0 snap-start overflow-y-auto">
            <MapPanel
              t={t}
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

        <nav className="flex gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <TabButton active={panel === 0} onClick={() => goTo(0)} t={t}>
            <Phone className="h-5 w-5" />
            Call
          </TabButton>
          <TabButton active={panel === 1} onClick={() => goTo(1)} t={t}>
            <MapIcon className="h-5 w-5" />
            Map
          </TabButton>
        </nav>
      </LiveKitRoom>
    </CallPresenceContext.Provider>
  );
}

/**
 * Announces this device on the presence channel only while it is actually
 * connected to the LiveKit room. Leaving or dropping removes it automatically.
 */
function CallHeaderMetadata({ roomId }: { roomId: string }) {
  const { localParticipant } = useLocalParticipant();
  const micTrack = localParticipant?.getTrackPublication(Track.Source.Microphone);
  const { isNoiseFilterEnabled, setNoiseFilterEnabled, isNoiseFilterPending } =
    useKrispNoiseFilter();

  useEffect(() => {
    if (micTrack && !isNoiseFilterEnabled && !isNoiseFilterPending) {
      setNoiseFilterEnabled(true).catch((error) => {
        console.warn("Krisp failed to load:", error);
      });
    }
  }, [micTrack, isNoiseFilterEnabled, isNoiseFilterPending, setNoiseFilterEnabled]);

  return (
    <div className="flex flex-col items-end text-right">
      <span className="text-[11px] font-bold text-[#0f6b66]">Line ID: {roomId}</span>
      <span className="text-[10px] text-slate-500">
        {isNoiseFilterEnabled
          ? "Noise filter on"
          : isNoiseFilterPending
          ? "Starting noise filter..."
          : "Noise filter off"}
      </span>
    </div>
  );
}

function PresenceTracker({ channel, role }: { channel: RealtimeChannel | null; role: Role }) {
  const state = useConnectionState();

  useEffect(() => {
    if (!channel || state !== ConnectionState.Connected) return;
    channel.track({ role, at: Date.now() });
    return () => {
      channel.untrack();
    };
  }, [channel, state, role]);

  return null;
}

function TabButton({
  active,
  onClick,
  children,
  t,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
  t: Theme;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-14 flex-1 items-center justify-center gap-2 rounded-2xl text-base font-bold transition ${
        active ? t.tabOn : t.tabOff
      }`}
    >
      {children}
    </button>
  );
}

function Chip({
  ok,
  label,
  icon: Icon,
  t,
}: {
  ok: boolean;
  label: string;
  icon: LucideIcon;
  t: Theme;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${
        ok ? t.chipOn : t.chipOff
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </span>
  );
}

/** Shown whenever this device is not in the LiveKit call. */
function JoinView({
  t,
  role,
  joining,
  joinError,
  everJoined,
  onJoin,
  otherLabel,
  otherInCall,
  operatorInCall,
  showOperator,
  myLocating,
  status,
}: {
  t: Theme;
  role: Role;
  joining: boolean;
  joinError: string | null;
  everJoined: boolean;
  onJoin: () => void;
  otherLabel: string;
  otherInCall: boolean;
  operatorInCall: boolean;
  showOperator: boolean;
  myLocating: boolean;
  status: string | null;
}) {
  const ended = status === 'resolved';
  const StatusIcon: LucideIcon =
    (status && STATUS_ICON[status]) || (everJoined ? PhoneOff : Phone);
  const OtherIcon: LucideIcon = role === 'resident' ? ShieldCheck : Users;

  const heading = ended
    ? 'Emergency resolved'
    : everJoined
    ? 'You are no longer on the call'
    : 'Join the call';

  const message =
    (status && STATUS_MESSAGE[status]) ||
    'Keep this screen open. Your location keeps sharing while it stays open.';

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-5 px-6 py-10 text-center">
      <div className={`flex h-28 w-28 items-center justify-center rounded-full ring-8 ring-white ${t.iconBox}`}>
        <StatusIcon className="h-14 w-14" />
      </div>

      <p className={`text-xs font-bold uppercase tracking-widest ${t.eyebrow}`}>
        {status ? (STATUS_LABEL[status] ?? status) : everJoined ? 'Disconnected' : 'Not connected'}
      </p>
      <h2 className="text-3xl font-extrabold tracking-tight">{heading}</h2>
      <p className={`max-w-xs text-base leading-relaxed ${t.muted}`}>{message}</p>

      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <Chip
          t={t}
          ok={otherInCall}
          icon={OtherIcon}
          label={otherInCall ? `${otherLabel} in call` : `${otherLabel} not in call`}
        />
        {showOperator && (
          <Chip
            t={t}
            ok={operatorInCall}
            icon={Headset}
            label={operatorInCall ? 'Operator in call' : 'Operator not in call'}
          />
        )}
        <Chip t={t} ok={myLocating} icon={MapPin} label={myLocating ? 'Your GPS live' : 'Your GPS waiting'} />
      </div>

      {!ended && (
        <button
          onClick={onJoin}
          disabled={joining}
          className={`flex min-h-16 w-full max-w-xs items-center justify-center gap-2 rounded-full px-4 text-lg font-bold disabled:opacity-60 ${t.primary}`}
        >
          {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Phone className="h-4 w-4" />}
          {joining ? 'Connecting…' : everJoined ? 'Rejoin call' : 'Join call'}
        </button>
      )}
      {joinError && <p role="alert" className={`text-sm ${t.error}`}>{joinError}</p>}
    </div>
  );
}

function DefaultCallPanel({
  t,
  role,
  otherInCall,
  operatorInCall,
  showOperator,
}: {
  t: Theme;
  role: Role;
  otherInCall: boolean;
  operatorInCall: boolean;
  showOperator: boolean;
}) {
  const room = useRoomContext();
  const state = useConnectionState();
  const { localParticipant } = useLocalParticipant();

  const otherLabel = role === 'resident' ? 'Responder' : 'Resident';
  const OtherIcon: LucideIcon = role === 'resident' ? ShieldCheck : Users;
  const connected = state === ConnectionState.Connected;
  const micOn = localParticipant.isMicrophoneEnabled;

  return (
    <div className="flex min-h-full flex-col items-center gap-6 px-6 py-10 text-center">
      <div className={`flex h-16 w-16 items-center justify-center rounded-2xl ${t.iconBox}`}>
        {connected ? <ShieldCheck className="h-8 w-8" /> : <Loader2 className="h-8 w-8 animate-spin" />}
      </div>
      <h2 className="text-xl font-bold">{connected ? 'Connected' : 'Connecting…'}</h2>

      <div className="flex flex-wrap justify-center gap-2 text-sm">
        <Chip
          t={t}
          ok={otherInCall}
          icon={OtherIcon}
          label={otherInCall ? `${otherLabel} in call` : `${otherLabel} not in call`}
        />
        {showOperator && (
          <Chip
            t={t}
            ok={operatorInCall}
            icon={Headset}
            label={operatorInCall ? 'Operator in call' : 'Operator not in call'}
          />
        )}
      </div>

      <div className="flex gap-6">
        <button
          onClick={() => localParticipant.setMicrophoneEnabled(!micOn)}
          aria-pressed={!micOn}
          className={`flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-full text-xs font-bold ${
            micOn ? t.tabOff : t.tabOn
          }`}
        >
          {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          {micOn ? 'Mute' : 'Unmute'}
        </button>
        <button
          onClick={() => room.disconnect()}
          className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-full bg-red-700 text-xs font-bold text-white"
        >
          <PhoneOff className="h-5 w-5" />
          End
        </button>
      </div>

      <p className={`max-w-xs text-xs ${t.muted}`}>
        Keep this screen open while you are on the call, so your location keeps sharing.
      </p>
    </div>
  );
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`;
}

function MapPanel({
  t,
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
  t: Theme;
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
  const resident = role === 'resident' ? mine : theirs;
  const responder = role === 'responder' ? mine : theirs;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="overflow-hidden rounded-3xl shadow-lg shadow-slate-900/10">
        <CallMap resident={resident} responder={responder} route={routeLine} routeKey={routeKey} />
      </div>

      {!mine && (
        <p className={`flex items-center justify-center gap-1.5 text-center text-xs ${t.warn}`}>
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Fetching your location… keep this screen open.
        </p>
      )}

      {canRoute && (
        <div className={`space-y-2 p-3 ${t.surface}`}>
          <div className="flex gap-2">
            <button
              onClick={onRoute}
              disabled={routing}
              className={`flex flex-1 items-center justify-center gap-2 min-h-14 rounded-2xl text-base font-bold disabled:opacity-60 ${t.primary}`}
            >
              <Navigation className="h-4 w-4" />
              {routing ? 'Calculating…' : hasRoute ? 'Recalculate route' : 'Route to Resident'}
            </button>
            {hasRoute && (
              <button
                onClick={onClear}
                className={`rounded-2xl border px-5 text-sm font-bold ${
                  t.tabOff
                } border-transparent`}
              >
                Clear
              </button>
            )}
          </div>

          {arrivedNotice && (
            <p className={`text-xs ${t.notice}`}>You've reached the location. Route cleared.</p>
          )}
          {hasRoute && remainingM !== null && (
            <p className="text-center text-2xl font-extrabold">{formatDistance(remainingM)} remaining</p>
          )}
          {destMoved && (
            <p className={`text-[11px] ${t.warn}`}>
              The Resident has moved. Tap Recalculate for an updated route.
            </p>
          )}
          {indirect && (
            <p className={`text-[11px] ${t.warn}`}>
              This route is much longer than the straight distance. Check the map before following it.
            </p>
          )}
          {hasRoute && <p className={`text-[10px] ${t.muted}`}>Routing by openrouteservice (HeiGIT)</p>}
          {routeError && <p className={`text-xs ${t.error}`}>{routeError}</p>}
        </div>
      )}

      {notesSlot}
    </div>
  );
}