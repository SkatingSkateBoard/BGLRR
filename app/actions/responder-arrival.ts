'use server';

// app/actions/responder-arrival.ts
// Records a responder's arrival. Only moves en_route -> on_scene, so a retry
// after a dropped connection can't overwrite an earlier arrival time.

import { revalidatePath } from 'next/cache';
import { createClient, createAdminClient } from '@/utils/supabase/server';

const DASHBOARD_PATH = '/pwa/responder/dashboard';

export async function markArrived(
  emergencyId: number,
  arrivedAt: string
): Promise<{ success: true } | { success: false; error: string }> {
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

  const admin = createAdminClient();
  const { error } = await admin
    .from('tbl_emergency_responders')
    .update({ status: 'on_scene', arrived_at: arrivedAt })
    .eq('emergency_req_id', emergencyId)
    .eq('responder_id', responder.id as number)
    .eq('status', 'en_route');

  if (error) return { success: false, error: error.message };

  revalidatePath(DASHBOARD_PATH);
  return { success: true };
}