import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/server';
import { notifyResponders } from '@/app/actions/notify';

// Runs every minute from the scheduled job. Wakes resting responders for standby
// emergencies that nobody has claimed 60 seconds after the first alert.
export async function POST(req: Request) {
  const secret = req.headers.get('x-webhook-secret');
  if (!process.env.ESCALATE_WEBHOOK_SECRET || secret !== process.env.ESCALATE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - 60_000).toISOString();

  const { data: due, error } = await admin
    .from('tbl_emergency_req')
    .select('id, category, resident_description')
    .eq('status', 'on-standby')
    .is('responder_id', null)
    .is('escalated_at', null)
    .eq('alert_all_responders', false)
    .lt('standby_notified_at', cutoff);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let escalated = 0;
  for (const emergency of due ?? []) {
    // Claim the escalation first, so overlapping runs can't escalate the same incident twice.
    const { data: claimed } = await admin
      .from('tbl_emergency_req')
      .update({ escalated_at: new Date().toISOString() })
      .eq('id', emergency.id)
      .is('escalated_at', null)
      .select('id')
      .maybeSingle();
    if (!claimed) continue;

    await notifyResponders(emergency, 'resting');
    escalated++;
  }

  return NextResponse.json({ escalated });
}