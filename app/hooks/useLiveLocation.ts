'use client';

import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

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

/**
 * Shares this device's GPS and call status with the other side.
 * Runs whether or not the device has joined the LiveKit call.
 * Channel: tracking:<roomKey>. Each role broadcasts under its own event name.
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

  // A ref so the snapshot always reads the latest call state without
  // recreating the channel when inCall changes.
  const inCallRef = useRef(inCall);
  useEffect(() => {
    inCallRef.current = inCall;
  }, [inCall]);

  // Lets the effect below push the current status right away.
  const pushStatusRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pushStatusRef.current?.();
  }, [inCall]);

  const otherRole: Role = role === 'resident' ? 'responder' : 'resident';
  const myEvent = `${role}_location`;
  const otherEvent = `${otherRole}_location`;

  useEffect(() => {
    let latest: LatLng | null = null;
    let ready = false;

    const snapshot = (): PresenceEntry => ({
      role,
      inCall: inCallRef.current,
      ...(latest ? { lat: latest.lat, lng: latest.lng, updatedAt: Date.now() } : {}),
    });

    const channel = supabase.channel(`tracking:${roomKey}`, {
      config: {
        broadcast: { self: false },
        presence: { key: role },
      },
    });

    // Sends the current status now, but only once the channel can send.
    pushStatusRef.current = () => {
      if (!ready) {
        console.log(`[status] ${role} not ready, skipped push`);
        return;
      }
      const snap = snapshot();
      console.log(`[status] ${role} pushing inCall=${snap.inCall}`);
      channel.track(snap);
    };

    channel
      .on('broadcast', { event: otherEvent }, ({ payload }) => {
        setTheirs({ lat: payload.lat, lng: payload.lng });
        setTheirsAt(Date.now());
      })
      .on('presence', { event: 'sync' }, () => {
        const entries = Object.values(channel.presenceState<PresenceEntry>()).flat();

        const otherIn = entries.some((p) => p.role === otherRole && p.inCall === true);
        setOtherInCall(otherIn);
        setOperatorInCall(entries.some((p) => p.role === 'operator' && p.inCall === true));

        const seen = entries.map((p) => `${p.role}:inCall=${p.inCall}`).join(', ');
        console.log(`[status] ${role} sees [${seen}] → other=${otherIn}`);

        const other = entries.find((p) => p.role === otherRole && p.lat != null && p.lng != null);
        if (other) {
          setTheirs({ lat: other.lat!, lng: other.lng! });
          setTheirsAt(other.updatedAt ?? Date.now());
        }
      })
      .subscribe(async (status) => {
        console.log(`[status] ${role} channel tracking:${roomKey} → ${status}`);
        // A channel can only send after it reaches SUBSCRIBED.
        if (status === 'SUBSCRIBED') {
          ready = true;
          await channel.track(snapshot());
        }
      });

    const watchId =
      'geolocation' in navigator
        ? navigator.geolocation.watchPosition(
            (position) => {
              latest = { lat: position.coords.latitude, lng: position.coords.longitude };
              setMine(latest);
            },
            (error) => console.error('GPS error:', error.message),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
          )
        : null;

    // Every BROADCAST_MS: send the latest fix (if any) and refresh presence,
    // including call status, even when there's no GPS fix yet.
    const timer = setInterval(() => {
      if (!ready) return;
      if (latest) {
        channel.send({
          type: 'broadcast',
          event: myEvent,
          payload: { lat: latest.lat, lng: latest.lng, timestamp: Date.now() },
        });
      }
      channel.track(snapshot());
    }, BROADCAST_MS);

    return () => {
      pushStatusRef.current = null;
      clearInterval(timer);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      supabase.removeChannel(channel);
    };
  }, [supabase, roomKey, role, otherRole, otherEvent, myEvent]);

  return { mine, theirs, theirsAt, otherInCall, operatorInCall };
}