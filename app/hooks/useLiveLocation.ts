'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export type LatLng = { lat: number; lng: number };
export type Role = 'resident' | 'responder';

const BROADCAST_MS = 3000;

/**
 * Shares this device's GPS with the other side of the call and receives theirs.
 * Channel: tracking:<roomKey>. Each role broadcasts under its own event name.
 */
export function useLiveLocations(
  supabase: SupabaseClient,
  roomKey: string,
  role: Role,
  enabled: boolean
) {
  const [mine, setMine] = useState<LatLng | null>(null);
  const [theirs, setTheirs] = useState<LatLng | null>(null);
  const [theirsAt, setTheirsAt] = useState<number | null>(null);

  const otherRole: Role = role === 'resident' ? 'responder' : 'resident';
  const myEvent = `${role}_location`;
  const otherEvent = `${otherRole}_location`;

  useEffect(() => {
    if (!enabled || !('geolocation' in navigator)) return;

    let latest: LatLng | null = null;
    let ready = false;

    const channel = supabase.channel(`tracking:${roomKey}`, {
      config: {
        broadcast: { self: false },
        presence: { key: role },
      },
    });

    channel
      .on('broadcast', { event: otherEvent }, ({ payload }) => {
        setTheirs({ lat: payload.lat, lng: payload.lng });
        setTheirsAt(Date.now());
      })
      .on('presence', { event: 'sync' }, () => {
        // Fires on join and on every change, so a refreshed page gets the other pin at once.
        const state = channel.presenceState<{
          role: Role;
          lat?: number;
          lng?: number;
          updatedAt?: number;
        }>();
        const other = Object.values(state)
          .flat()
          .find((p) => p.role === otherRole && p.lat != null && p.lng != null);
        if (other) {
          setTheirs({ lat: other.lat!, lng: other.lng! });
          setTheirsAt(other.updatedAt ?? Date.now());
        }
      })
      .subscribe(async (status) => {
        // A channel can only send after it reaches SUBSCRIBED.
        if (status === 'SUBSCRIBED') {
          ready = true;
          if (latest) {
            await channel.track({ role, lat: latest.lat, lng: latest.lng, updatedAt: Date.now() });
          }
        }
      });

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        latest = { lat: position.coords.latitude, lng: position.coords.longitude };
        setMine(latest);
      },
      (error) => console.error('GPS error:', error.message),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    // Send at most every BROADCAST_MS, no matter how often GPS fires.
    const timer = setInterval(() => {
      if (!ready || !latest) return;
      const { lat, lng } = latest;
      const timestamp = Date.now();

      channel.send({
        type: 'broadcast',
        event: myEvent,
        payload: { lat, lng, timestamp },
      });
      channel.track({ role, lat, lng, updatedAt: timestamp });
    }, BROADCAST_MS);

    return () => {
      clearInterval(timer);
      navigator.geolocation.clearWatch(watchId);
      supabase.removeChannel(channel);
    };
  }, [supabase, roomKey, role, enabled, otherRole, myEvent, otherEvent]);

  return { mine, theirs, theirsAt };
}