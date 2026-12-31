'use client';

import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { savePushSubscription } from '@/app/actions/notify';

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

// Asks for the microphone, and for notifications on the web, once when the dashboard opens.
// Only asks while each permission is still undecided. Renders nothing.
export default function permissions() {
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    askMicrophone();
    // In the app, notifications are asked by NativePush.
    if (!Capacitor.isNativePlatform()) askNotifications();
  }, []);

  return null;
}

async function askMicrophone() {
  try {
    if (!navigator.mediaDevices?.getUserMedia) return;
    const status = await navigator.permissions
      ?.query({ name: 'microphone' as PermissionName })
      .catch(() => null);
    if (status && status.state !== 'prompt') return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    // Denied or no microphone. The settings screen shows the current state.
  }
}

async function askNotifications() {
  try {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
    if (Notification.permission !== 'default') return;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) return;

    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key),
      }));

    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return;

    await savePushSubscription({
      userId: null,
      role: 'responder',
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    });
  } catch {
    // Left for the settings screen to retry.
  }
}