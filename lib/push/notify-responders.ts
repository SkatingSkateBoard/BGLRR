// lib/push/notify-responders.ts
// Sends the standby alarm to Android responders.

import { createAdminClient } from '@/utils/supabase/server';
import { channelForCategory } from '@/lib/push/channels';
import { sendAlarm } from '@/lib/push/fcm';
import { buildResponderAlert, type EmergencyMessageInput } from '@/lib/push/emergency-message';

export async function notifyFcmResponders(
  emergency: EmergencyMessageInput,
  allowed: Set<string> | null
) {
  try {
    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from('tbl_fcm_tokens')
      .select('token, user_id')
      .eq('role', 'responder');

    if (error || !rows?.length) return { sent: 0 };

    const targets = rows.filter(
      (r) => allowed === null || (r.user_id != null && allowed.has(r.user_id as string))
    );
    if (!targets.length) return { sent: 0 };

    const { title, body } = buildResponderAlert(emergency);

    const { sent, dead } = await sendAlarm(
      targets.map((r) => r.token as string),
      {
        channelId: channelForCategory(emergency.category ?? null),
        fullscreen: true,
        title,
        body,
        data: {
          type: 'emergency',
          emergencyId: String(emergency.id),
          url: '/pwa/responder/dashboard',
        },
      }
    );

    if (dead.length) await admin.from('tbl_fcm_tokens').delete().in('token', dead);
    return { sent };
  } catch (err) {
    console.error('[notifyFcmResponders]', err);
    return { sent: 0 };
  }
}