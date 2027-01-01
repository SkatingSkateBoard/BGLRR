import { NextResponse } from 'next/server';
import { createAdminClient } from '@/utils/supabase/server';
import { notifyResponders } from '@/app/actions/notify';
import { sendBackupAlert } from '@/lib/push/backup-alert';

// Runs every minute from the scheduled job.
// 1. Unclaimed emergencies on standby: re-alert every responder at most once a minute.
// 2. Open backup requests with no backup joined yet: re-alert every responder at most once a minute.
// The lead does not count as a backup.
export async function POST(req: Request) {
  const secret = req.headers.get('x-webhook-secret');
  if (!process.env.ESCALATE_WEBHOOK_SECRET || secret !== process.env.ESCALATE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - 60_000).toISOString();

  // 1. Standby emergencies.
  const { data: due, error } = await admin
    .from('tbl_emergency_req')
    .select('id, category, resident_description, standby_notified_at, location_label')
    .eq('status', 'on-standby')
    .is('responder_id', null)
    .lt('standby_notified_at', cutoff);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let repeated = 0;
  for (const emergency of due ?? []) {
    const { data: claimed } = await admin
      .from('tbl_emergency_req')
      .update({ standby_notified_at: new Date().toISOString() })
      .eq('id', emergency.id)
      .eq('standby_notified_at', emergency.standby_notified_at)
      .select('id')
      .maybeSingle();
    if (!claimed) continue;

       const { data: result } = await admin
      .from('tbl_emergency_result')
      .select('operator_notes')
      .eq('emergency_req_id', emergency.id)
      .maybeSingle();

    await notifyResponders(
      {
        id: emergency.id,
        category: emergency.category ?? undefined,
        resident_description: emergency.resident_description ?? undefined,
        location_label: emergency.location_label ?? undefined,
        operator_notes: result?.operator_notes ?? undefined,
      },
      'all'
    );
    repeated++;
  }

  // 2. Backup requests that nobody has answered yet.
  const { data: backupDue, error: backupErr } = await admin
    .from('tbl_emergency_req')
    .select('id, category, backup_note, backup_notified_at, responder_id')
    .eq('status', 'resolving')
    .not('backup_requested_at', 'is', null)
    .lt('backup_notified_at', cutoff);

  if (backupErr) return NextResponse.json({ error: backupErr.message }, { status: 500 });

  let backupRepeated = 0;
  for (const em of backupDue ?? []) {
    // Count only responders other than the lead.
    const { count } = await admin
      .from('tbl_emergency_responders')
      .select('id', { count: 'exact', head: true })
      .eq('emergency_req_id', em.id)
      .neq('responder_id', em.responder_id)
      .in('status', ['en_route', 'on_scene']);
    if ((count ?? 0) > 0) continue;

    const { data: claimed } = await admin
      .from('tbl_emergency_req')
      .update({ backup_notified_at: new Date().toISOString() })
      .eq('id', em.id)
      .eq('backup_notified_at', em.backup_notified_at)
      .select('id')
      .maybeSingle();
    if (!claimed) continue;

    await sendBackupAlert({
      id: em.id,
      category: em.category ?? null,
      note: em.backup_note ?? '',
    });
    backupRepeated++;
  }

  return NextResponse.json({ repeated, backupRepeated });
}