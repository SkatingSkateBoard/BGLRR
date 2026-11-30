'use client';

// app/pwa/(Responder-PWA)/responder/call/[room-id]/call-room.tsx

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/utils/supabase/client';
import { getResponderCallToken, resolveEmergency, getRouteToResident } from '@/app/actions/responder';  
import CallShell from '@/components/call/call-shell';
import NotesPanel from '@/components/call/notes-panel';
import type { LatLng } from '@/app/hooks/useLiveLocation';

const DASHBOARD = '/pwa/responder/dashboard';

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

  const [session, setSession] = useState<{ token: string; serverUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [coords, setCoords] = useState<LatLng | null>(null);

  const leave = () => router.replace(DASHBOARD);

  // Used for the first join and for Rejoin. The server still verifies assignment and 'resolving'.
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

  // Mint the first token.
  useEffect(() => {
    let cancelled = false;
    getResponderCallToken(emergencyId).then((res) => {
      if (cancelled) return;
      if (res.success) {
        setSession({ token: res.token, serverUrl: res.serverUrl });
      } else {
        setError(res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [emergencyId]);

  // Resident's last saved location from SQL, used as a fallback for their pin.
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

  if (ended || error) return <Fallback>{ended ?? error}</Fallback>;

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 text-sm text-slate-300">
        Preparing call…
      </div>
    );
  }

  return (
    <CallShell
      role="responder"
      emergencyId={emergencyId}
      roomKey={`emergency-${emergencyId}`}
      supabase={supabase}
      initialToken={session.token}
      initialServerUrl={session.serverUrl}
      fetchToken={fetchToken}
      onExit={leave}
      otherFallback={coords}
      notesSlot={<NotesPanel emergencyId={emergencyId} onResolve={handleResolve} />}
      fetchRoute={(from, to) => getRouteToResident(emergencyId, from, to)}
    />
  );  
}