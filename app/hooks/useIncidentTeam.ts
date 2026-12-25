'use client';

// app/hooks/useIncidentTeam.ts
// Shares a responder's GPS with everyone on the same incident and receives theirs.
// Channel: team:emergency-<id>. Presence tells us who is online; broadcasts carry fixes.
// This is separate from the call channel (tracking:emergency-<id>), so backups never
// send positions into the lead's call.
//
// Observers (the operator, or the lead's call map) pass responderId = null. They listen
// only: they are not tracked in presence and they send nothing.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { NATIVE_FIX_EVENT } from '@/lib/native-gps';

export type TeamRole = 'lead' | 'backup';
export type TeamFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  ts: number;
  role: TeamRole | null;
};
export type TeamPositions = Record<number, TeamFix>;

type FixPayload = {
  responderId: number;
  role: TeamRole | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  ts: number;
};

const SEND_MS = 3000;
// A fix older than this is treated as missing.
export const TEAM_FRESH_MS = 2 * 60 * 1000;

export function useIncidentTeam(
  supabase: SupabaseClient,
  emergencyId: number,
  responderId: number | null,
  role: TeamRole | null = null,
  enabled = true
) {
  const [positions, setPositions] = useState<TeamPositions>({});
  const [online, setOnline] = useState<number[]>([]);
  const [me, setMe] = useState<TeamFix | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const latestRef = useRef<TeamFix | null>(null);

  // Presence and incoming fixes. Runs for responders and observers alike.
  useEffect(() => {
    if (!enabled) return;

    const channel = supabase.channel(`team:emergency-${emergencyId}`, {
      config: {
        broadcast: { self: false },
        // Only responders are tracked in presence. Observers are not.
        presence: responderId !== null ? { key: String(responderId) } : {},
      },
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
          [p.responderId]: {
            lat: p.lat,
            lng: p.lng,
            accuracy: p.accuracy ?? null,
            ts: p.ts,
            role: p.role ?? null,
          },
        }));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          subscribedRef.current = true;
          if (responderId !== null) {
            await channel.track({ responderId, role });
          }
        }
      });

    return () => {
      subscribedRef.current = false;
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId, responderId, role, enabled]);

  // This device's GPS: keep the latest fix and send it to the team every few seconds.
  // Only responders send. Observers return early.
  useEffect(() => {
    if (!enabled || responderId === null || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix: TeamFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          ts: Date.now(),
          role,
        };
        latestRef.current = fix;
        setMe(fix);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    const onNativeFix = (e: Event) => {
      const d = (e as CustomEvent<{ lat: number; lng: number; accuracy: number | null; ts: number }>).detail;
      const fix: TeamFix = { lat: d.lat, lng: d.lng, accuracy: d.accuracy ?? null, ts: d.ts, role };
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
        role,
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
  }, [responderId, role, enabled]);

  return { positions, online, me };
}

// Fresh backup positions only. The lead and the resident pins come from the call channel,
// so the lead is excluded here.
export function freshBackupFixes(positions: TeamPositions): { lat: number; lng: number }[] {
  const now = Date.now();
  return Object.values(positions)
    .filter((f) => f.role === 'backup' && now - f.ts < TEAM_FRESH_MS)
    .map((f) => ({ lat: f.lat, lng: f.lng }));
}

// Read-only: backup positions for an incident. Pass null to turn it off (for example, for residents).
export function useBackupLocations(
  supabase: SupabaseClient,
  emergencyId: number | null
): { lat: number; lng: number }[] {
  const { positions } = useIncidentTeam(supabase, emergencyId ?? 0, null, null, emergencyId !== null);
  return useMemo(() => freshBackupFixes(positions), [positions]);
}