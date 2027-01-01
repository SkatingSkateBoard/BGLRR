'use client';

// app/pwa/(Responder-PWA)/responder/call/[room-id]/call-room.tsx

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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
import ResidentStyleCallPanel from '@/components/call/resident-style-call-panel';
import { usePreviewMode } from '@/lib/usePreviewMode';
import { useSearchParams } from 'next/navigation';

const DASHBOARD = '/pwa/responder/dashboard';

// Only shown when the emergency ends. The call itself has no exit.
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
  const searchParams = useSearchParams();
  const previewMode = usePreviewMode();
  const previewCategory = searchParams.get('category');
  const [supabase] = useState(() => createClient());
  const callKey = `responder-call-${emergencyId}`;

  const [ended, setEnded] = useState<string | null>(null);
  const [coords, setCoords] = useState<LatLng | null>(null);
  const [category, setCategory] = useState<string | null>(previewCategory);
  const [autoJoin, setAutoJoin] = useState(false);

  // Set while this responder's own resolve is in flight, so the realtime
  // status change caused by it doesn't show the "ended" screen early.
  const leavingRef = useRef(false);

  // 'autojoin' is set by the dashboard's Join button and used once.
  useEffect(() => {
    if (localStorage.getItem(callKey) === 'autojoin') {
      localStorage.setItem(callKey, 'joined');
      setAutoJoin(true);
    }
  }, [callKey]);

  const fetchToken = useCallback(async () => {
    const res = await getResponderCallToken(emergencyId);
    return res.success
      ? { token: res.token, serverUrl: res.serverUrl }
      : { error: res.error };
  }, [emergencyId]);

  const handleResolve = async (notes: string, photo: File | null) => {
    if (previewMode) return { success: true as const };
    leavingRef.current = true;
    const res = await resolveEmergency(emergencyId, notes, photo);
    if (res.success) {
      localStorage.removeItem(callKey);
      router.replace(DASHBOARD);
    } else {
      leavingRef.current = false;
    }
    return res;
  };

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('tbl_emergency_req')
      .select('category, current_latitude, current_longitude')
      .eq('id', emergencyId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.current_latitude != null && data?.current_longitude != null) {
          setCoords({ lat: data.current_latitude, lng: data.current_longitude });
        }
        if (!cancelled && data?.category) setCategory(data.category);
      });

    const channel = supabase
      .channel(`responder-call-${emergencyId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tbl_emergency_req', filter: `id=eq.${emergencyId}` },
        (payload: any) => {
          if (leavingRef.current) return;
          const row = payload.new ?? {};
          if (row.status !== 'resolving') {
            setEnded('This emergency has ended.');
            return;
          }
          if (row.current_latitude != null && row.current_longitude != null) {
            setCoords({ lat: row.current_latitude, lng: row.current_longitude });
          }
          if (row.category) setCategory(row.category);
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
      preview={previewMode}
      category={category}
      autoJoin={autoJoin}
      onJoined={() => localStorage.setItem(callKey, 'joined')}
      otherFallback={coords}
      fetchRoute={(from, to) => getRouteToResident(emergencyId, from, to)}
      notesSlot={<NotesPanel emergencyId={emergencyId} onResolve={handleResolve} />}
      callPanel={<ResidentStyleCallPanel roomId={`emergency-${emergencyId}`} role="responder" category={category} />}
    />
  );
}