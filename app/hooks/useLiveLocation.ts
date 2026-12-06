'use client';

import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

export type LatLng = { lat: number; lng: number };
export type Role = 'resident' | 'responder';

const BROADCAST_MS = 3000;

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

// One channel per topic per device. Shared by every hook instance on this device.
type SharedEntry = {
  channel: RealtimeChannel;
  refs: number;
  ready: boolean;
  readyListeners: Set<() => void>;
  syncHandlers: Set<() => void>;
  handlers: Map<string, Set<Handler>>;
};

const shared = new Map<string, SharedEntry>();

// Every event this module listens for. 'hello' is the handshake.
const EVENTS = ['resident_location', 'responder_location', 'hello'];

const log = (...args: unknown[]) => console.log('[tracking]', ...args);

function addHandler(entry: SharedEntry, event: string, fn: Handler) {
  let set = entry.handlers.get(event);
  if (!set) {
    set = new Set();
    entry.handlers.set(event, set);
  }
  set.add(fn);
}

function removeHandler(entry: SharedEntry, event: string, fn: Handler) {
  entry.handlers.get(event)?.delete(fn);
}

function acquireChannel(supabase: SupabaseClient, topic: string, instanceId: string): SharedEntry {
  const existing = shared.get(topic);
  if (existing) {
    existing.refs += 1;
    log(`reuse ${topic} refs=${existing.refs} instance=${instanceId}`);
    return existing;
  }

  const channel = supabase.channel(topic, {
    config: { broadcast: { self: false }, presence: { key: instanceId } },
  });

  const entry: SharedEntry = {
    channel,
    refs: 1,
    ready: false,
    readyListeners: new Set(),
    syncHandlers: new Set(),
    handlers: new Map(),
  };
  shared.set(topic, entry);
  log(`create ${topic} instance=${instanceId}`);

  // All listeners are attached before subscribe(). Each event fans out to every instance.
  channel.on('presence', { event: 'sync' }, () => {
    entry.syncHandlers.forEach((fn) => fn());
  });
  for (const event of EVENTS) {
    channel.on('broadcast', { event }, ({ payload }) => {
      entry.handlers.get(event)?.forEach((fn) => fn(payload));
    });
  }

  channel.subscribe((status, err) => {
    log(`${topic} status=${status}`, err ?? '');
    if (status === 'SUBSCRIBED') {
      entry.ready = true;
      entry.readyListeners.forEach((fn) => fn());
    }
    if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
      entry.ready = false;
    }
  });

  return entry;
}

function releaseChannel(supabase: SupabaseClient, topic: string, instanceId: string) {
  const entry = shared.get(topic);
  if (!entry) return;
  entry.refs -= 1;
  log(`release ${topic} refs=${entry.refs} instance=${instanceId}`);
  if (entry.refs <= 0) {
    log(`remove ${topic}`);
    shared.delete(topic);
    entry.channel.untrack();
    supabase.removeChannel(entry.channel);
  }
}

/**
 * Shares this device's GPS and call status with the other side.
 * Channel: tracking:<roomKey>, shared by every instance on this device.
 *
 * Coordinates travel as broadcasts. When a side becomes ready it sends a
 * 'hello', and every other side replies at once with its latest fix. So a
 * late subscriber gets the other side's position without depending on presence
 * timing.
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
    const channel = entry.channel;

    const snapshot = (): PresenceEntry => ({
      role,
      inCall: inCallRef.current,
      ...(latest ? { lat: latest.lat, lng: latest.lng, updatedAt: Date.now() } : {}),
    });

    // Presence: call status and last known fix.
    const push = () => {
      if (closed || !entry.ready) return;
      channel.track(snapshot());
    };
    pushRef.current = push;

    // Send our latest fix as a broadcast, if we have one.
    const sendFix = () => {
      if (closed || !entry.ready || !latest) return;
      channel.send({
        type: 'broadcast',
        event: myEvent,
        payload: { lat: latest.lat, lng: latest.lng, timestamp: Date.now() },
      });
    };

    // The other side's fix arrives as a broadcast.
    const onOtherFix: Handler = (payload: Fix) => {
      if (payload?.lat == null || payload?.lng == null) return;
      setTheirs({ lat: payload.lat, lng: payload.lng });
      setTheirsAt(Date.now());
    };

    // Someone new announced itself: reply with our fix and presence right away.
    const onHello: Handler = (payload: { role?: string }) => {
      if (payload?.role === role) return; // ignore our own kind
      sendFix();
      push();
    };

    // Presence sync: call status, and a fix if the other side has one.
    const onSync = () => {
      const entries = Object.values(channel.presenceState<PresenceEntry>()).flat();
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

    // Announce ourselves once the channel is subscribed.
    const announce = () => {
      if (closed || !entry.ready) return;
      push();
      channel.send({ type: 'broadcast', event: 'hello', payload: { role } });
      log(`${role} announced hello`);
    };

    addHandler(entry, otherEvent, onOtherFix);
    addHandler(entry, 'hello', onHello);
    entry.syncHandlers.add(onSync);

    const onReady = () => announce();
    entry.readyListeners.add(onReady);
    if (entry.ready) announce();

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

    // Every BROADCAST_MS: send our fix and refresh presence.
    const timer = setInterval(() => {
      if (closed || !entry.ready) return;
      sendFix();
      push();
    }, BROADCAST_MS);

    return () => {
      closed = true;
      log(`cleanup ${role} instance=${instanceId}`);
      pushRef.current = null;
      clearInterval(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      entry.readyListeners.delete(onReady);
      entry.syncHandlers.delete(onSync);
      removeHandler(entry, otherEvent, onOtherFix);
      removeHandler(entry, 'hello', onHello);
      releaseChannel(supabase, topic, instanceId);
    };
  }, [supabase, roomKey, role, otherRole, otherEvent, myEvent]);

  return { mine, theirs, theirsAt, otherInCall, operatorInCall };
}