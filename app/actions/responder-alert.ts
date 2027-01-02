'use server';

// app/actions/responder-alert.ts
// What the in-app alert needs that the live emergency row does not carry: the operator's notes,
// and whether the signed-in responder is the lead on this emergency (the lead does not get the backup pop-up).

import { createClient, createAdminClient } from '@/utils/supabase/server';

type Result =
  | { success: true; isLead: boolean; operatorNotes: string | null }
  | { success: false; error: string };

export async function getResponderAlertDetails(emergencyId: number): Promise<Result> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not signed in.' };

  const admin = createAdminClient();

  const { data: responder } = await admin
    .from('tbl_responder')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (!responder) return { success: false, error: 'No responder profile is linked to this account.' };

  const { data: em } = await admin
    .from('tbl_emergency_req')
    .select('responder_id')
    .eq('id', emergencyId)
    .maybeSingle();

  const { data: result } = await admin
    .from('tbl_emergency_result')
    .select('operator_notes')
    .eq('emergency_req_id', emergencyId)
    .maybeSingle();

  return {
    success: true,
    isLead: em?.responder_id === responder.id,
    operatorNotes: (result?.operator_notes as string | null) ?? null,
  };
}