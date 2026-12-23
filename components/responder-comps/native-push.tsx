'use client';

// components/responder-comps/native-push.tsx
// Android only: asks for notification permission, creates the native channels,
// and saves this device's FCM token. Renders nothing; does nothing on the web.

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { saveFcmToken } from '@/app/actions/fcm';
import { CHANNELS, ANNOUNCEMENT_CHANNEL } from '@/lib/push/channels';
import { AlarmChannels } from '@/lib/native-alarm-channels';
import { setDeviceToken } from '@/lib/native-push-token';

export default function NativePush() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let removeListener: (() => void) | undefined;

    (async () => {
      const perm = await PushNotifications.requestPermissions();
      if (perm.receive !== 'granted') return;

      await AlarmChannels.createChannels({
        channels: CHANNELS.map((c) => ({ ...c, alarm: c.id !== ANNOUNCEMENT_CHANNEL })),
      });

      const handle = await PushNotifications.addListener('registration', (t) => {
        setDeviceToken(t.value);
        saveFcmToken(t.value);
      });
      removeListener = () => handle.remove();

      await PushNotifications.register();
    })();

    return () => {
      removeListener?.();
    };
  }, []);

  return null;
}