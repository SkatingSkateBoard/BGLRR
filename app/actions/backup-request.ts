'use server';

// app/actions/backup-request.ts
// The lead asks for backup, with a note saying what is needed. Only the lead of an active
// emergency can send it, and only while no backup has joined yet. The lead does not count as a backup.

import { createClient, createAdminClient } from '@/utils/supabase/server';
import { sendBackupAlert } from '@/lib/push/backup-alert';

const MAX_NOTE = 280;

type Result = { success: true } | { success: false; error: string };

export async function requestBackup(emergencyId: number, note: string): Promise<Result> {
  const text = note.trim();
  if (!text) {
    return { success: false, error: 'Write a short note so backups know what is needed.' };
  }
  if (text.length > MAX_NOTE) {
    return { success: false, error: `Keep the note under ${MAX_NOTE} characters.` };
  }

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
  if (!responder) {
    return { success: false, error: 'No responder profile is linked to this account.' };
  }

  const { data: em, error: emErr } = await admin
    .from('tbl_emergency_req')
    .select('id, category, status, responder_id, backup_requested_at')
    .eq('id', emergencyId)
    .maybeSingle();
  if (emErr || !em) return { success: false, error: 'Emergency not found.' };

  if (em.responder_id !== responder.id || em.status !== 'resolving') {
    return { success: false, error: 'Only the lead of an active emergency can request backup.' };
  }

  // Count only responders other than the lead. The lead also has a row on the team table.
  const { count } = await admin
    .from('tbl_emergency_responders')
    .select('id', { count: 'exact', head: true })
    .eq('emergency_req_id', emergencyId)
    .neq('responder_id', em.responder_id)
    .in('status', ['en_route', 'on_scene']);
  const joined = (count ?? 0) > 0;

  if (em.backup_requested_at && !joined) {
    return { success: false, error: 'Backup is already requested.' };
  }

  const now = new Date().toISOString();
  const { error: updErr } = await admin
    .from('tbl_emergency_req')
    .update({ backup_requested_at: now, backup_notified_at: now, backup_note: text })
    .eq('id', emergencyId)
    .eq('responder_id', responder.id);
  if (updErr) return { success: false, error: updErr.message };

  await sendBackupAlert({ id: emergencyId, category: em.category ?? null, note: text });
  return { success: true };
}