import { createAdminClient } from '@/utils/supabase/server';
import { ANNOUNCEMENT_CHANNEL } from '@/lib/push/channels';
import { sendAlarm } from '@/lib/push/fcm';

export async function notifyFcmAnnouncement(announcement: {
  id: number | string;
  title: string;
  description?: string;
}) {
  try {
    const admin = createAdminClient();
    const { data: rows, error } = await admin
      .from('tbl_fcm_tokens')
      .select('token')
      .eq('role', 'resident');

    if (error || !rows?.length) return { sent: 0 };

    const { sent, dead } = await sendAlarm(
      rows.map((r) => r.token as string),
      {
        channelId: ANNOUNCEMENT_CHANNEL,
        title: `📢 ${announcement.title}`,
        body: announcement.description?.slice(0, 140) || 'New announcement from BGLRR.',
        data: {
          type: 'announcement',
          announcementId: String(announcement.id),
          url: '/pwa',
        },
      }
    );

    if (dead.length) await admin.from('tbl_fcm_tokens').delete().in('token', dead);
    return { sent };
  } catch (err) {
    console.error('[notifyFcmAnnouncement]', err);
    return { sent: 0 };
  }
}