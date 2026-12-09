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
 * Operator side of the live map. Shares the same tracking channel as the
 * resident and responder screens (tracking:<roomKey>).
 *
 * - Receives resident_location and responder_location broadcasts.
 * - Announces itself with a 'hello', so both sides reply with their latest fix.
 * - Tracks its own GPS locally for the "YOU" pin. It does not broadcast it.
 */
export function useOperatorLocations(
  supabase: SupabaseClient,
  roomKey: string,
  inCall: boolean
) {
  const [mine, setMine] = useState<LatLng | null>(null);
  const [resident, setResident] = useState<LatLng | null>(null);
  const [responder, setResponder] = useState<LatLng | null>(null);

  useEffect(() => {
    if (!inCall) return;

    const topic = `tracking:${roomKey}`;
    const instanceId = `operator-${Math.random().toString(36).slice(2, 8)}`;
    let closed = false;

    const entry = acquireChannel(supabase, topic, instanceId);

    // Presence only: marks the operator as in the call for the other screens.
    const push = () => {
      if (closed || !entry.ready) return;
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

    // Runs on first connect and again after every reconnect.
    const onReady = () => announce();
    entry.readyListeners.add(onReady);
    if (entry.ready) announce();

    const watchId =
      'geolocation' in navigator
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
      try {
        entry.channel.untrack();
      } catch {
        // Ignore.
      }
      releaseChannel(supabase, entry, instanceId);
    };
  }, [supabase, roomKey, inCall]);

  return { mine, resident, responder };
}