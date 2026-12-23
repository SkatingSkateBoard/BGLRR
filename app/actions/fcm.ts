'use server';

// app/actions/fcm.ts
// Saves an Android device's FCM token for the signed-in responder.

import { createClient, createAdminClient } from '@/utils/supabase/server';

export async function saveFcmToken(
  token: string
): Promise<{ success: true } | { success: false; error: string }> {
  if (!token || token.length > 4096) return { success: false, error: 'Invalid token.' };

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
  if (!responder) return { success: false, error: 'Not a responder account.' };

  const { error } = await admin.from('tbl_fcm_tokens').upsert(
    {
      user_id: user.id,
      role: 'responder',
      token,
      platform: 'android',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'token' }
  );

  if (error) return { success: false, error: error.message };
  return { success: true };
}