'use client';

// components/responder/incident-team-screen.tsx
// Team map for one incident: the resident pin plus every responder on it.

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/client';
import { getTeamView, type TeamView } from '@/app/actions/responder-team';
import { useIncidentTeam } from '@/app/hooks/useIncidentTeam';
import type { MapPin } from './team-map';

const TeamMap = dynamic(() => import('./team-map'), {
  ssr: false,
  loading: () => <div className="h-80 w-full rounded-2xl bg-slate-200" />,
});

const DASHBOARD = '/pwa/responder/dashboard';

type LatLng = { lat: number; lng: number };

function initials(name: string) {
  const letters = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return letters || 'R';
}

export default function IncidentTeamScreen({ emergencyId }: { emergencyId: number }) {
  const [supabase] = useState(() => createClient());
  const [view, setView] = useState<TeamView | null>(null);
  const [resident, setResident] = useState<LatLng | null>(null);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const responderId = view?.me.responderId ?? null;
  const myRole = view?.me.role ?? null;
  const { positions, online, me } = useIncidentTeam(supabase, emergencyId, responderId, myRole);

  // Load the team and the resident pin once.
  useEffect(() => {
    let cancelled = false;
    getTeamView(emergencyId).then((res) => {
      if (cancelled) return;
      if (!res.success) {
        setError(res.error);
        return;
      }
      setView(res.view);
      const e = res.view.emergency;
      if (e.current_latitude != null && e.current_longitude != null) {
        setResident({ lat: e.current_latitude, lng: e.current_longitude });
      }
      if (e.status !== 'resolving') setEnded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [emergencyId]);

  // Live resident pin, and the signal that the incident has ended.
  useEffect(() => {
    const channel = supabase
      .channel(`team-resident-${emergencyId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tbl_emergency_req', filter: `id=eq.${emergencyId}` },
        (payload: any) => {
          const row = payload.new ?? {};
          if (row.status !== 'resolving') {
            setEnded(true);
            return;
          }
          if (row.current_latitude != null && row.current_longitude != null) {
            setResident({ lat: row.current_latitude, lng: row.current_longitude });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId]);

  const members = view?.members ?? [];

  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = [];
    if (resident) {
      list.push({ key: 'resident', label: 'R', color: '#dc2626', lat: resident.lat, lng: resident.lng });
    }
    for (const m of members) {
      const pos = m.responderId === responderId ? me : positions[m.responderId] ?? null;
      if (!pos) continue;
      list.push({
        key: `r-${m.responderId}`,
        label: initials(m.name),
        color: m.role === 'lead' ? '#059669' : '#0284c7',
        lat: pos.lat,
        lng: pos.lng,
      });
    }
    return list;
  }, [resident, members, positions, me, responderId]);

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-100 p-6 text-center">
        <p className="text-sm text-red-700">{error}</p>
        <Link href={DASHBOARD} className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white">
          Back to dashboard
        </Link>
      </div>
    );
  }

  if (!view) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">
        Loading team map…
      </div>
    );
  }

  return (
        <div className="fixed inset-0 flex flex-col overflow-y-auto overscroll-contain bg-slate-100 text-slate-900">
      <header className="bg-slate-900 px-5 pb-4 pt-6 text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-red-300">Team map</p>
        <h1 className="mt-0.5 text-xl font-extrabold">Emergency #{emergencyId}</h1>
        <p className="text-xs text-slate-400">{view.emergency.category}</p>
      </header>

      <main className="flex flex-1 flex-col gap-4 p-4">
        {ended && (
          <div className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700">
            This emergency has ended. Your location is no longer shared for it.
          </div>
        )}

        <TeamMap pins={pins} className="h-80 w-full" />

        <section className="space-y-2 rounded-3xl bg-white p-4 shadow-sm">
          <h2 className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-slate-500">
            Team ({members.length})
          </h2>
          {members.map((m) => {
            const isMe = m.responderId === responderId;
            const isOnline = isMe || online.includes(m.responderId);
            const hasFix = isMe ? me !== null : positions[m.responderId] !== undefined;
            return (
              <div
                key={m.responderId}
                className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3"
              >
                <div>
                  <p className="text-sm font-semibold">
                    {m.name}
                    {isMe ? ' (you)' : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    {m.role === 'lead' ? 'Lead' : 'Backup'} · {m.status === 'on_scene' ? 'On scene' : 'En route'}
                  </p>
                </div>
                <span className={`text-xs font-semibold ${isOnline ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {!isOnline ? 'Offline' : hasFix ? 'Sharing' : 'No GPS yet'}
                </span>
              </div>
            );
          })}
        </section>

        <Link
          href={DASHBOARD}
          className="block rounded-2xl bg-slate-900 py-3.5 text-center text-sm font-bold text-white"
        >
          Back to dashboard
        </Link>
      </main>
    </div>
  );
}