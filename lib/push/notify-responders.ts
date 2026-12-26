// lib/push/notify-responders.ts
// Sends the standby alarm to Android responders.

import { createAdminClient } from '@/utils/supabase/server';
import { channelForCategory, soundForChannel } from '@/lib/push/channels';
import { sendAlarm } from '@/lib/push/fcm';

export async function notifyFcmResponders(
  emergency: {
    id: number | string;
    category?: string;
    resident_description?: string;
  },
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

    const channelId = channelForCategory(emergency.category);
    const label = (emergency.category || 'emergency').toUpperCase();

    const { sent, dead } = await sendAlarm(
      targets.map((r) => r.token as string),
      {
        channelId,
        sound: soundForChannel(channelId),
        title: `🚨 [${label}] Request #${emergency.id}`,
        body: emergency.resident_description
          ? `"${emergency.resident_description}" — Tap to claim now.`
          : 'New emergency on standby — Tap to claim now.',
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