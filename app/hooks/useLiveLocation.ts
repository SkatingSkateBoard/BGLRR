'use client';

import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { NATIVE_FIX_EVENT } from '@/lib/native-gps';

export type LatLng = { lat: number; lng: number };
export type Role = 'resident' | 'responder';

const BROADCAST_MS = 3000;
const RETRY_MS = 2000; // wait before rebuilding a dead channel
const GRACE_MS = 2000; // keep an unused channel alive, so a route change can reuse it

type PresenceEntry = {
  role: Role | 'operator';
  inCall?: boolean;
  lat?: number;
  lng?: number;
  updatedAt?: number;
};

type Fix = { lat: number; lng: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (payload: any) => void;

// One channel per topic per device, shared by every hook instance on this device.
export type SharedEntry = {
  topic: string;
  presenceKey: string;
  channel: RealtimeChannel;
  gen: number; // bumps on every (re)connect, so callbacks from old channels are ignored
  refs: number;
  ready: boolean;
  disposed: boolean;
  retryTimer: ReturnType<typeof setTimeout> | null;
  disposeTimer: ReturnType<typeof setTimeout> | null;
  readyListeners: Set<() => void>;
  syncHandlers: Set<() => void>;
  handlers: Map<string, Set<Handler>>;
};

const shared = new Map<string, SharedEntry>();

// 'hello' is the handshake: a side that becomes ready announces itself,
// and everyone already there replies with their latest fix.
const EVENTS = ['resident_location', 'responder_location', 'hello'];

const log = (...args: unknown[]) => console.log('[tracking]', ...args);

export function addHandler(entry: SharedEntry, event: string, fn: Handler) {
  let set = entry.handlers.get(event);
  if (!set) {
    set = new Set();
    entry.handlers.set(event, set);
  }
  set.add(fn);
}

export function removeHandler(entry: SharedEntry, event: string, fn: Handler) {
  entry.handlers.get(event)?.delete(fn);
}

// Builds a fresh channel for the entry. Every listener is attached before subscribe().
function connect(supabase: SupabaseClient, entry: SharedEntry) {
  const gen = ++entry.gen;
  entry.ready = false;

  const channel = supabase.channel(entry.topic, {
    config: { broadcast: { self: false }, presence: { key: entry.presenceKey } },
  });
  entry.channel = channel;

  channel.on('presence', { event: 'sync' }, () => {
    if (entry.gen !== gen) return;
    entry.syncHandlers.forEach((fn) => fn());
  });

  for (const event of EVENTS) {
    channel.on('broadcast', { event }, ({ payload }) => {
      if (entry.gen !== gen) return;
      entry.handlers.get(event)?.forEach((fn) => fn(payload));
    });
  }

  channel.subscribe((status, err) => {
    if (entry.gen !== gen || entry.disposed) return; // stale channel, ignore
    log(`${entry.topic} status=${status}`, err ?? '');

    if (status === 'SUBSCRIBED') {
      entry.ready = true;
      entry.readyListeners.forEach((fn) => fn());
      return;
    }

    if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      entry.ready = false;
      scheduleReconnect(supabase, entry, RETRY_MS);
    }
  });
}

// Tears down the dead channel and builds a new one.
function scheduleReconnect(supabase: SupabaseClient, entry: SharedEntry, delay: number) {
  if (entry.disposed || entry.retryTimer) return;

  entry.retryTimer = setTimeout(async () => {
    entry.retryTimer = null;
    if (entry.disposed) return;

    log(`reconnect ${entry.topic}`);
    entry.gen += 1; // ignore anything the old channel still reports
    entry.ready = false;
    try {
      await supabase.removeChannel(entry.channel);
    } catch {
      // Already gone.
    }
    if (entry.disposed) return;
    connect(supabase, entry);
  }, delay);
}

function reconnectNow(supabase: SupabaseClient, entry: SharedEntry) {
  if (entry.disposed) return;
  if (entry.retryTimer) {
    clearTimeout(entry.retryTimer);
    entry.retryTimer = null;
  }
  scheduleReconnect(supabase, entry, 0);
}

export function acquireChannel(supabase: SupabaseClient, topic: string, instanceId: string): SharedEntry {
  const existing = shared.get(topic);
  if (existing && !existing.disposed) {
    if (existing.disposeTimer) {
      clearTimeout(existing.disposeTimer);
      existing.disposeTimer = null;
      log(`revive ${topic} (reused within grace period)`);
    }
    existing.refs += 1;
    log(`reuse ${topic} refs=${existing.refs} instance=${instanceId}`);
    return existing;
  }

  const entry: SharedEntry = {
    topic,
    presenceKey: instanceId,
    channel: null as unknown as RealtimeChannel, // set by connect() just below
    gen: 0,
    refs: 1,
    ready: false,
    disposed: false,
    retryTimer: null,
    disposeTimer: null,
    readyListeners: new Set(),
    syncHandlers: new Set(),
    handlers: new Map(),
  };
  shared.set(topic, entry);
  log(`create ${topic} instance=${instanceId}`);
  connect(supabase, entry);
  return entry;
}

export function releaseChannel(supabase: SupabaseClient, entry: SharedEntry, instanceId: string) {
  entry.refs -= 1;
  log(`release ${entry.topic} refs=${entry.refs} instance=${instanceId}`);
  if (entry.refs > 0 || entry.disposeTimer) return;

  // Last user left. Wait a moment, in case another screen is about to use it.
  entry.disposeTimer = setTimeout(() => {
    entry.disposeTimer = null;
    if (entry.refs > 0 || entry.disposed) return;

    log(`remove ${entry.topic}`);
    entry.disposed = true;
    entry.gen += 1;
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
    if (shared.get(entry.topic) === entry) shared.delete(entry.topic);
    try {
      entry.channel.untrack();
    } catch {
      // Ignore.
    }
    supabase.removeChannel(entry.channel);
  }, GRACE_MS);
}

/**
 * Shares this device's GPS and call status with the other side.
 * Channel: tracking:<roomKey>, shared by every instance on this device.
 *
 * - Coordinates travel as broadcasts, with a 'hello' handshake on connect.
 * - The channel outlives a route change (grace period) and rebuilds itself
 *   if the connection drops.
 */
export function useLiveLocations(
  supabase: SupabaseClient,
  roomKey: string,
  role: Role,
  inCall: boolean
) {
  const [mine, setMine] = useState<LatLng | null>(null);
  const [theirs, setTheirs] = useState<LatLng | null>(null);
  const [theirsAt, setTheirsAt] = useState<number | null>(null);
  const [otherInCall, setOtherInCall] = useState(false);
  const [operatorInCall, setOperatorInCall] = useState(false);

  const inCallRef = useRef(inCall);
  inCallRef.current = inCall;

  const pushRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pushRef.current?.();
  }, [inCall]);

  const otherRole: Role = role === 'resident' ? 'responder' : 'resident';
  const myEvent = `${role}_location`;
  const otherEvent = `${otherRole}_location`;

  useEffect(() => {
    const topic = `tracking:${roomKey}`;
    const instanceId = `${role}-${Math.random().toString(36).slice(2, 8)}`;
    let latest: Fix | null = null;
    let closed = false;

    const entry = acquireChannel(supabase, topic, instanceId);

    const snapshot = (): PresenceEntry => ({
      role,
      inCall: inCallRef.current,
      ...(latest ? { lat: latest.lat, lng: latest.lng, updatedAt: Date.now() } : {}),
    });

    // Presence: call status and last known fix.
    const push = () => {
      if (closed || !entry.ready) return;
      entry.channel.track(snapshot());
    };
    pushRef.current = push;

    // Send our latest fix as a broadcast, if we have one.
    const sendFix = () => {
      if (closed || !entry.ready || !latest) return;
      entry.channel.send({
        type: 'broadcast',
        event: myEvent,
        payload: { lat: latest.lat, lng: latest.lng, timestamp: Date.now() },
      });
    };

    const onOtherFix: Handler = (payload: Fix) => {
      if (payload?.lat == null || payload?.lng == null) return;
      setTheirs({ lat: payload.lat, lng: payload.lng });
      setTheirsAt(Date.now());
    };

    // Someone announced themselves: reply with our fix and presence right away.
    const onHello: Handler = (payload: { role?: string }) => {
      if (payload?.role === role) return;
      sendFix();
      push();
    };

    const onSync = () => {
      const entries = Object.values(entry.channel.presenceState<PresenceEntry>()).flat();
      const otherIn = entries.some((p) => p.role === otherRole && p.inCall === true);
      setOtherInCall(otherIn);
      setOperatorInCall(entries.some((p) => p.role === 'operator' && p.inCall === true));

      const seen = entries.map((p) => `${p.role}:inCall=${p.inCall}`).join(', ');
      log(`${role} sees [${seen}] other=${otherIn}`);

      const other = entries.find((p) => p.role === otherRole && p.lat != null && p.lng != null);
      if (other) {
        setTheirs({ lat: other.lat!, lng: other.lng! });
        setTheirsAt(other.updatedAt ?? Date.now());
      }
    };

    const announce = () => {
      if (closed || !entry.ready) return;
      push();
      entry.channel.send({ type: 'broadcast', event: 'hello', payload: { role } });
      log(`${role} announced hello`);
    };

    addHandler(entry, otherEvent, onOtherFix);
    addHandler(entry, 'hello', onHello);
    entry.syncHandlers.add(onSync);

    // Runs on first connect and again after every reconnect.
    const onReady = () => announce();
    entry.readyListeners.add(onReady);
    if (entry.ready) announce();

    // Phones often drop the socket while the PWA is in the background.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !entry.ready) reconnectNow(supabase, entry);
    };
    const onOnline = () => {
      if (!entry.ready) reconnectNow(supabase, entry);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    const watchId =
      'geolocation' in navigator
        ? navigator.geolocation.watchPosition(
            (position) => {
              latest = { lat: position.coords.latitude, lng: position.coords.longitude };
              setMine(latest);
            },
            (error) => log('GPS error', error.message),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
          )
        : null;

    const onNativeFix = (e: Event) => {
      const d = (e as CustomEvent<Fix>).detail;
      latest = { lat: d.lat, lng: d.lng };
      setMine(latest);
    };
    window.addEventListener(NATIVE_FIX_EVENT, onNativeFix);

    const timer = setInterval(() => {
      if (closed || !entry.ready) return;
      sendFix();
      push();
    }, BROADCAST_MS);

    return () => {
      closed = true;
      window.removeEventListener(NATIVE_FIX_EVENT, onNativeFix);
      log(`cleanup ${role} instance=${instanceId}`);
      pushRef.current = null;
      clearInterval(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      entry.readyListeners.delete(onReady);
      entry.syncHandlers.delete(onSync);
      removeHandler(entry, otherEvent, onOtherFix);
      removeHandler(entry, 'hello', onHello);
      releaseChannel(supabase, entry, instanceId);
    };
  }, [supabase, roomKey, role, otherRole, otherEvent, myEvent]);

  return { mine, theirs, theirsAt, otherInCall, operatorInCall };
}