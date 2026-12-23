'use client';

// app/hooks/useIncidentTeam.ts
// Shares this responder's GPS with everyone on the same incident and receives theirs.
// Channel: team:emergency-<id>. Presence tells us who is online; broadcasts carry fixes.
// This is separate from the call channel (tracking:emergency-<id>), so backups never
// send positions into the lead's call.

import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { NATIVE_FIX_EVENT } from '@/lib/native-gps';
export type TeamFix = { lat: number; lng: number; accuracy: number | null; ts: number };
export type TeamPositions = Record<number, TeamFix>;

type FixPayload = {
  responderId: number;
  lat: number;
  lng: number;
  accuracy: number | null;
  ts: number;
};

const SEND_MS = 3000;

export function useIncidentTeam(
  supabase: SupabaseClient,
  emergencyId: number,
  responderId: number | null
) {
  const [positions, setPositions] = useState<TeamPositions>({});
  const [online, setOnline] = useState<number[]>([]);
  const [me, setMe] = useState<TeamFix | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const latestRef = useRef<TeamFix | null>(null);

  // Presence and incoming fixes.
  useEffect(() => {
    if (responderId === null) return;

    const channel = supabase.channel(`team:emergency-${emergencyId}`, {
      config: { broadcast: { self: false }, presence: { key: String(responderId) } },
    });
    channelRef.current = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        const ids = Object.keys(channel.presenceState()).map(Number);
        setOnline(ids);
        // Forget positions of anyone who has left the channel.
        setPositions((prev) => {
          const next: TeamPositions = {};
          for (const id of ids) {
            if (prev[id]) next[id] = prev[id];
          }
          return next;
        });
      })
      .on('broadcast', { event: 'fix' }, ({ payload }) => {
        const p = payload as FixPayload;
        if (p.responderId === responderId) return;
        if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
        setPositions((prev) => ({
          ...prev,
          [p.responderId]: { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? null, ts: p.ts },
        }));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          subscribedRef.current = true;
          await channel.track({ responderId });
        }
      });

    return () => {
      subscribedRef.current = false;
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId, responderId]);

  // This device's GPS: keep the latest fix and send it to the team every few seconds.
  useEffect(() => {
    if (responderId === null || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: TeamFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          ts: Date.now(),
        };
        latestRef.current = fix;
        setMe(fix);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

     const onNativeFix = (e: Event) => {
      const fix = (e as CustomEvent<TeamFix>).detail;
      latestRef.current = fix;
      setMe(fix);
    };
    window.addEventListener(NATIVE_FIX_EVENT, onNativeFix);

    const timer = setInterval(() => {
      const fix = latestRef.current;
      const channel = channelRef.current;
      if (!fix || !channel || !subscribedRef.current) return;

      const payload: FixPayload = {
        responderId,
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        ts: fix.ts,
      };
      channel.send({ type: 'broadcast', event: 'fix', payload });
    }, SEND_MS);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.removeEventListener(NATIVE_FIX_EVENT, onNativeFix);
      clearInterval(timer);
    };
  }, [responderId]);

  return { positions, online, me };
}