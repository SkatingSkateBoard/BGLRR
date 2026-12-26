import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/server';
import { notifyResponders } from '@/app/actions/notify';

// Runs every minute from the scheduled job. While an emergency on standby is still
// unclaimed, re-alerts every responder at most once a minute.
export async function POST(req: Request) {
  const secret = req.headers.get('x-webhook-secret');
  if (!process.env.ESCALATE_WEBHOOK_SECRET || secret !== process.env.ESCALATE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - 60_000).toISOString();

  const { data: due, error } = await admin
    .from('tbl_emergency_req')
    .select('id, category, resident_description, standby_notified_at')
    .eq('status', 'on-standby')
    .is('responder_id', null)
    .lt('standby_notified_at', cutoff);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let repeated = 0;
  for (const emergency of due ?? []) {
    // Only proceed if nobody else has already re-alerted this round.
    const { data: claimed } = await admin
      .from('tbl_emergency_req')
      .update({ standby_notified_at: new Date().toISOString() })
      .eq('id', emergency.id)
      .eq('standby_notified_at', emergency.standby_notified_at)
      .select('id')
      .maybeSingle();
    if (!claimed) continue;

    await notifyResponders(
      {
        id: emergency.id,
        category: emergency.category ?? undefined,
        resident_description: emergency.resident_description ?? undefined,
      },
      'all'
    );
    repeated++;
  }

  return NextResponse.json({ repeated });
}