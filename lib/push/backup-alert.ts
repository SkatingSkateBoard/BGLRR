// lib/push/backup-alert.ts
// Sends the "backup needed" alert to every responder, in the app and on the web.
// The alert carries the lead's note plus the incident context, so backups know what they are walking into.

import * as webpush from 'web-push';
import { createAdminClient } from '@/utils/supabase/server';
import { channelForCategory } from '@/lib/push/channels';
import { sendAlarm } from '@/lib/push/fcm';
import { buildBackupAlert } from '@/lib/push/emergency-message';

export async function sendBackupAlert(emergency: {
  id: number;
  category: string | null;
  note: string;
}) {
  const admin = createAdminClient();

  const { data: req } = await admin
    .from('tbl_emergency_req')
    .select('resident_description, location_label')
    .eq('id', emergency.id)
    .maybeSingle();

  const { data: result } = await admin
    .from('tbl_emergency_result')
    .select('operator_notes')
    .eq('emergency_req_id', emergency.id)
    .maybeSingle();

  const { title, body } = buildBackupAlert({
    id: emergency.id,
    category: emergency.category,
    resident_description: req?.resident_description ?? null,
    location_label: req?.location_label ?? null,
    operator_notes: result?.operator_notes ?? null,
    responder_notes: emergency.note,
  });
  const url = '/pwa/responder/dashboard';

  // App. Every responder gets it, resting included, the same as the repeat alerts.
  const { data: tokenRows } = await admin
    .from('tbl_fcm_tokens')
    .select('token')
    .eq('role', 'responder');
  const tokens = (tokenRows ?? []).map((r) => r.token as string);

  if (tokens.length) {
    const { dead } = await sendAlarm(tokens, {
      channelId: channelForCategory(emergency.category),
      fullscreen: true,
      title,
      body,
      data: { type: 'backup', emergencyId: String(emergency.id), url },
    });
    if (dead.length) await admin.from('tbl_fcm_tokens').delete().in('token', dead);
  }

  // Web.
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );

  const { data: subs } = await admin
    .from('tbl_push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('role', 'responder');

  const payload = JSON.stringify({ type: 'backup', title, body, emergencyId: emergency.id, url });

  await Promise.all(
    (subs ?? []).map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          payload,
          { TTL: 60, urgency: 'high' }
        );
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await admin.from('tbl_push_subscriptions').delete().eq('id', row.id);
        }
      }
    })
  );
}