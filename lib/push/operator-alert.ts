// lib/push/operator-alert.ts
// One web push to each subscribed operator when a new emergency comes in. Sent once per request.

import * as webpush from 'web-push';
import { createAdminClient } from '@/utils/supabase/server';

const PART_LIMIT = 120;

function clip(text: string, max = PART_LIMIT) {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export async function notifyOperatorsOnce(emergency: {
  id: number | string;
  category?: string | null;
  resident_description?: string | null;
  location_label?: string | null;
}) {
  const admin = createAdminClient();

  const { data: subs } = await admin
    .from('tbl_push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('role', 'operator');
  if (!subs?.length) return;

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!
  );

  const category = (emergency.category || 'EMERGENCY').toUpperCase();
  const parts: string[] = [];

  const said = emergency.resident_description?.trim();
  if (said) parts.push(`Resident said: "${clip(said)}"`);

  const place = emergency.location_label?.trim();
  parts.push(`Location: ${place ? clip(place) : 'not set'}`);

  parts.push('Open the dashboard to take the call.');

  const payload = JSON.stringify({
    type: 'operator-incident',
    title: `New ${category} emergency · Request #${emergency.id}`,
    body: parts.join(' · '),
    emergencyId: emergency.id,
    url: '/operator/dashboard',
  });

  await Promise.all(
    subs.map(async (row) => {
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