'use client';

// components/responder/team-location-share.tsx
// Sends this responder's GPS to the incident team (lead and backups alike), and
// detects arrival at the incident pin. Renders nothing.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { getTeamView } from '@/app/actions/responder-team';
import { markArrived } from '@/app/actions/responder-arrival';
import {
  useIncidentTeam,
  type TeamFix,
  type TeamPositions,
  type TeamRole,
} from '@/app/hooks/useIncidentTeam';
import {
  ARRIVAL_CONFIRMATIONS,
  ARRIVAL_MAX_ACCURACY_M,
  ARRIVAL_RADIUS_M,
  haversineMeters,
} from '@/lib/haverSine';
import {
  clearPendingArrival,
  loadPendingArrival,
  savePendingArrival,
} from '@/lib/arrival-queue';

// This responder's latest fix and the other team members' fixes.
export type TeamSnapshot = { me: TeamFix | null; positions: TeamPositions };

type Props = {
  emergencyId: number;
  myStatus: 'en_route' | 'on_scene';
  incidentLat: number | null;
  incidentLng: number | null;
  // Sent with every fix so the operator and the lead's call map know who is a backup.
  role: TeamRole;
  // Must be a stable function (for example a state setter), or this will re-run every render.
  onTeamUpdate?: (snapshot: TeamSnapshot) => void;
};

export default function TeamLocationShare({
  emergencyId,
  myStatus,
  incidentLat,
  incidentLng,
  role,
  onTeamUpdate,
}: Props) {
  const [supabase] = useState(() => createClient());
  const [responderId, setResponderId] = useState<number | null>(null);
  const { me, positions } = useIncidentTeam(supabase, emergencyId, responderId, role);

  // Report live positions up (the lead's call page uses them to show backups).
  useEffect(() => {
    onTeamUpdate?.({ me, positions });
  }, [me, positions, onTeamUpdate]);

  // Kept in refs so GPS ticks don't cause re-renders.
  const insideCountRef = useRef(0);
  const lastTsRef = useRef<number | null>(null);
  const arrivedRef = useRef(myStatus === 'on_scene');
  const syncingRef = useRef(false);

  // Sends a saved arrival to the server. Keeps it on the device if this fails.
  const trySync = useCallback(async () => {
    if (syncingRef.current) return;
    const pending = loadPendingArrival(emergencyId);
    if (!pending) return;

    syncingRef.current = true;
    try {
      const res = await markArrived(pending.emergencyId, pending.arrivedAt);
      if (res.success) clearPendingArrival(emergencyId);
    } catch {
      // Offline or server unreachable: the pending arrival stays and is retried.
    } finally {
      syncingRef.current = false;
    }
  }, [emergencyId]);

  // Resolve this responder's ID, then retry any pending arrival on load and on reconnect.
  useEffect(() => {
    let cancelled = false;
    getTeamView(emergencyId).then((res) => {
      if (!cancelled && res.success) setResponderId(res.view.me.responderId);
    });

    const onOnline = () => {
      trySync();
    };
    window.addEventListener('online', onOnline);
    trySync();

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
    };
  }, [emergencyId, trySync]);

  // Once the server says on scene, stop checking for arrival.
  useEffect(() => {
    if (myStatus === 'on_scene') arrivedRef.current = true;
  }, [myStatus]);

  // Arrival check on every new GPS fix.
  useEffect(() => {
    if (!me) return;
    if (lastTsRef.current === me.ts) return;
    lastTsRef.current = me.ts;

    if (loadPendingArrival(emergencyId)) trySync();

    if (arrivedRef.current || myStatus !== 'en_route') return;
    if (incidentLat === null || incidentLng === null) return;

    if (me.accuracy === null || me.accuracy > ARRIVAL_MAX_ACCURACY_M) {
      insideCountRef.current = 0;
      return;
    }

    const meters = haversineMeters(me, { lat: incidentLat, lng: incidentLng });
    if (meters > ARRIVAL_RADIUS_M) {
      insideCountRef.current = 0;
      return;
    }

    insideCountRef.current += 1;
    if (insideCountRef.current < ARRIVAL_CONFIRMATIONS) return;

    // Confirmed. The arrival time is the fix that confirmed it.
    arrivedRef.current = true;
    savePendingArrival({ emergencyId, arrivedAt: new Date(me.ts).toISOString() });
    trySync();
  }, [me, myStatus, incidentLat, incidentLng, emergencyId, trySync]);

  return null;
}