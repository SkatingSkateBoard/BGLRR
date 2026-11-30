'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import {
  getResponderCallToken,
  getRouteToResident,
  resolveEmergency,
} from '@/app/actions/responder';
import CallShell from '@/components/call/call-shell';
import NotesPanel from '@/components/call/notes-panel';
import type { LatLng } from '@/app/hooks/useLiveLocation';

const DASHBOARD = '/pwa/responder/dashboard';

// Only used when the emergency ends. The call itself has no exit.
function Fallback({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-900 px-6 text-center text-white">
      {children}
      <Link
        href={DASHBOARD}
        className="w-full max-w-xs rounded-2xl bg-white px-4 py-3.5 text-center text-sm font-bold text-slate-900"
      >
        Back to dashboard
      </Link>
    </div>
  );
}

export default function CallRoom({ emergencyId }: { emergencyId: number }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [ended, setEnded] = useState<string | null>(null);
  const [coords, setCoords] = useState<LatLng | null>(null);

  // Called by the shell on Join and Rejoin. Nothing connects on page open.
  const fetchToken = useCallback(async () => {
    const res = await getResponderCallToken(emergencyId);
    return res.success
      ? { token: res.token, serverUrl: res.serverUrl }
      : { error: res.error };
  }, [emergencyId]);

  // Saves the notes and resolves in one server call. On success, leave the call screen.
  const handleResolve = async (notes: string) => {
    const res = await resolveEmergency(emergencyId, notes);
    if (res.success) router.replace(DASHBOARD);
    return res;
  };

  // Resident's last saved location, used as a fallback for their pin.
  // End the view if the emergency leaves 'resolving'.
  useEffect(() => {
    let cancelled = false;
    supabase
      .from('tbl_emergency_req')
      .select('current_latitude, current_longitude')
      .eq('id', emergencyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.current_latitude != null && data?.current_longitude != null) {
          setCoords({ lat: data.current_latitude, lng: data.current_longitude });
        }
      });

    const channel = supabase
      .channel(`responder-call-${emergencyId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tbl_emergency_req', filter: `id=eq.${emergencyId}` },
        (payload: any) => {
          const row = payload.new ?? {};
          if (row.status !== 'resolving') {
            setEnded('This emergency has ended.');
            return;
          }
          if (row.current_latitude != null && row.current_longitude != null) {
            setCoords({ lat: row.current_latitude, lng: row.current_longitude });
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId]);

  if (ended) return <Fallback>{ended}</Fallback>;

  return (
    <CallShell
      role="responder"
      emergencyId={emergencyId}
      roomKey={`emergency-${emergencyId}`}
      supabase={supabase}
      fetchToken={fetchToken}
      otherFallback={coords}
      fetchRoute={(from, to) => getRouteToResident(emergencyId, from, to)}
      notesSlot={<NotesPanel emergencyId={emergencyId} onResolve={handleResolve} />}
    />
  );
}