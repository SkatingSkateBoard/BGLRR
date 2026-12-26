'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  acquireChannel,
  addHandler,
  releaseChannel,
  removeHandler,
  type LatLng,
} from '@/app/hooks/useLiveLocation';

type Fix = { lat: number; lng: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (payload: any) => void;

/**
 * Operator side of the live map. Shares tracking:<roomKey> with the resident and responder.
 *
 * - enabled: when false, nothing is joined and all positions are cleared.
 * - announceInCall: true on the call page (marks the operator as in call).
 *   false on the Emergencies screen (view only, never marks the operator in call).
 * - watchOwnGps: when false, the operator's own GPS is not read. Defaults to true.
 * - Always sends 'hello', so residents and responders reply with their latest fix.
 */
export function useOperatorLocations(
  supabase: SupabaseClient,
  roomKey: string,
  enabled: boolean,
  {
    announceInCall = true,
    watchOwnGps = true,
  }: { announceInCall?: boolean; watchOwnGps?: boolean } = {}
) {
  const [mine, setMine] = useState<LatLng | null>(null);
  const [resident, setResident] = useState<LatLng | null>(null);
  const [responder, setResponder] = useState<LatLng | null>(null);

  useEffect(() => {
    if (!enabled) {
      setMine(null);
      setResident(null);
      setResponder(null);
      return;
    }

    // Clear positions from a previous room before the new one reports in.
    setResident(null);
    setResponder(null);
    if (!watchOwnGps) setMine(null);

    const topic = `tracking:${roomKey}`;
    const instanceId = `operator-${Math.random().toString(36).slice(2, 8)}`;
    let closed = false;

    const entry = acquireChannel(supabase, topic, instanceId);

    const push = () => {
      if (closed || !entry.ready || !announceInCall) return;
      entry.channel.track({ role: 'operator', inCall: true });
    };

    const announce = () => {
      if (closed || !entry.ready) return;
      push();
      entry.channel.send({ type: 'broadcast', event: 'hello', payload: { role: 'operator' } });
    };

    const onResident: Handler = (payload: Fix) => {
      if (payload?.lat == null || payload?.lng == null) return;
      setResident({ lat: payload.lat, lng: payload.lng });
    };

    const onResponder: Handler = (payload: Fix) => {
      if (payload?.lat == null || payload?.lng == null) return;
      setResponder({ lat: payload.lat, lng: payload.lng });
    };

    addHandler(entry, 'resident_location', onResident);
    addHandler(entry, 'responder_location', onResponder);

    const onReady = () => announce();
    entry.readyListeners.add(onReady);
    if (entry.ready) announce();

    // The operator's own GPS only runs when watchOwnGps is true.
    const watchId =
      watchOwnGps && 'geolocation' in navigator
        ? navigator.geolocation.watchPosition(
            (position) => {
              setMine({ lat: position.coords.latitude, lng: position.coords.longitude });
            },
            (error) => console.warn('[operator] GPS error', error.message),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
          )
        : null;

    return () => {
      closed = true;
      entry.readyListeners.delete(onReady);
      removeHandler(entry, 'resident_location', onResident);
      removeHandler(entry, 'responder_location', onResponder);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (announceInCall) {
        try {
          entry.channel.untrack();
        } catch {
          // Ignore.
        }
      }
      releaseChannel(supabase, entry, instanceId);
    };
  }, [supabase, roomKey, enabled, announceInCall, watchOwnGps]);

  return { mine, resident, responder };
}