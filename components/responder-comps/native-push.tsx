'use client';

// components/responder/native-push.tsx
// Android only: asks for notification permission, creates the alarm channels,
// and saves this device's FCM token. Renders nothing; does nothing on the web.

import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { saveFcmToken } from '@/app/actions/fcm';
import { CHANNELS } from '@/lib/push/channels';

export default function NativePush() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let removeListener: (() => void) | undefined;

    (async () => {
      const perm = await PushNotifications.requestPermissions();
      if (perm.receive !== 'granted') return;

      // Channels must exist before a message arrives. Sound is fixed per channel on Android.
      for (const c of CHANNELS) {
          await PushNotifications.createChannel({
          id: c.id,
          name: c.name,
          description: c.description,
          importance: 4,
          visibility: 1,
          vibration: true,
          ...(c.sound ? { sound: c.sound } : {}),
        });
      }

      const handle = await PushNotifications.addListener('registration', (t) => {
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