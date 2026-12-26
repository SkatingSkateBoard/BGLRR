// lib/push/duty.ts
// Decides which responders get the alarm for an emergency.

import type { SupabaseClient } from '@supabase/supabase-js';

type ResponderRow = { user_id: string | null; duty_status: string; resting_until: string | null };

function isResting(r: ResponderRow, now: number) {
  if (r.duty_status !== 'resting') return false;
  // Resting with no end time means "until I turn it back on". Otherwise resting ends when the timer passes.
  return r.resting_until === null || new Date(r.resting_until).getTime() > now;
}

async function loadResponders(admin: SupabaseClient): Promise<ResponderRow[]> {
  const { data } = await admin
    .from('tbl_responder')
    .select('user_id, duty_status, resting_until');
  return (data ?? []) as ResponderRow[];
}

// First alert: user IDs of responders who are on duty, or null to alert everyone (all-hands).
export async function userIdsToAlert(
  admin: SupabaseClient,
  emergencyId: number | string
): Promise<Set<string> | null> {
  const { data: emergency } = await admin
    .from('tbl_emergency_req')
    .select('alert_all_responders')
    .eq('id', emergencyId)
    .maybeSingle();

  if (emergency?.alert_all_responders) return null;

  const now = Date.now();
  const onDuty = (await loadResponders(admin)).filter(
    (r) => r.user_id && !isResting(r, now)
  );
  return new Set(onDuty.map((r) => r.user_id as string));
}

// Escalation: user IDs of responders who are resting right now.
export async function restingUserIds(admin: SupabaseClient): Promise<Set<string>> {
  const now = Date.now();
  const resting = (await loadResponders(admin)).filter(
    (r) => r.user_id && isResting(r, now)
  );
  return new Set(resting.map((r) => r.user_id as string));
}