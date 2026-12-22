'use server';

// app/actions/responder-team.ts
// Read-only team view for the incident map: who is on this incident, and the
// caller's own role. Only a responder with an active join row can read it.

import { createClient, createAdminClient } from '@/utils/supabase/server';

export type TeamMember = {
  responderId: number;
  name: string;
  role: 'lead' | 'backup';
  status: 'en_route' | 'on_scene';
  arrivedAt: string | null;
};

export type TeamView = {
  emergency: {
    id: number;
    category: string;
    status: string;
    resident_description: string | null;
    current_latitude: number | null;
    current_longitude: number | null;
    updated_at: string | null;
  };
  me: { responderId: number; role: 'lead' | 'backup' };
  members: TeamMember[];
};

type TeamResult = { success: true; view: TeamView } | { success: false; error: string };

export async function getTeamView(emergencyId: number): Promise<TeamResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not signed in.' };

  const { data: responder, error: respErr } = await supabase
    .from('tbl_responder')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (respErr || !responder) {
    return { success: false, error: 'No responder profile is linked to this account.' };
  }
  const responderId = responder.id as number;

  const admin = createAdminClient();

  const { data: emergency, error: emErr } = await admin
    .from('tbl_emergency_req')
    .select('id, category, status, resident_description, current_latitude, current_longitude, updated_at, responder_id')
    .eq('id', emergencyId)
    .maybeSingle();

  if (emErr) return { success: false, error: emErr.message };
  if (!emergency) return { success: false, error: 'Emergency not found.' };

  const { data: rows, error: rowsErr } = await admin
    .from('tbl_emergency_responders')
    .select('responder_id, status, arrived_at')
    .eq('emergency_req_id', emergencyId)
    .in('status', ['en_route', 'on_scene']);

  if (rowsErr) return { success: false, error: rowsErr.message };

  const onIncident = rows ?? [];
  if (!onIncident.some((r) => r.responder_id === responderId)) {
    return { success: false, error: 'You are not on this incident.' };
  }

  const ids = onIncident.map((r) => r.responder_id as number);
  const { data: people, error: peopleErr } = await admin
    .from('tbl_responder')
    .select('id, first_name, surname')
    .in('id', ids);

  if (peopleErr) return { success: false, error: peopleErr.message };

  const nameOf = new Map<number, string>();
  for (const p of people ?? []) {
    const name = [p.first_name, p.surname].filter(Boolean).join(' ');
    nameOf.set(p.id as number, name || `Responder ${p.id}`);
  }

  const leadId = (emergency.responder_id as number | null) ?? null;

  const members: TeamMember[] = onIncident.map((r) => {
    const id = r.responder_id as number;
    return {
      responderId: id,
      name: nameOf.get(id) ?? `Responder ${id}`,
      role: id === leadId ? 'lead' : 'backup',
      status: r.status as 'en_route' | 'on_scene',
      arrivedAt: (r.arrived_at as string | null) ?? null,
    };
  });

  return {
    success: true,
    view: {
      emergency: {
        id: emergency.id as number,
        category: emergency.category as string,
        status: emergency.status as string,
        resident_description: (emergency.resident_description as string | null) ?? null,
        current_latitude: (emergency.current_latitude as number | null) ?? null,
        current_longitude: (emergency.current_longitude as number | null) ?? null,
        updated_at: (emergency.updated_at as string | null) ?? null,
      },
      me: { responderId, role: leadId === responderId ? 'lead' : 'backup' },
      members,
    },
  };
}