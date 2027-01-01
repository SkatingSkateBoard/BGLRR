"use client";

import * as React from "react";
import { savePushSubscription } from "@/app/actions/notify";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

// Subscribes this operator browser to web push, so a new emergency reaches it even when the
// dashboard is not on screen. Asks on load, and again on the first click if the browser blocked the first try.
export function OperatorPush() {
  const busy = React.useRef(false);

  React.useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return;

    const subscribe = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        if (Notification.permission === "denied") return;
        if (Notification.permission === "default") {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") return;
        }

        const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
        if (!key) return;

        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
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
          role: "operator",
          endpoint: json.endpoint,
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        });
      } catch {
        // The next click tries again.
      } finally {
        busy.current = false;
      }
    };

    subscribe();
    const onFirstClick = () => {
      subscribe();
    };
    window.addEventListener("pointerdown", onFirstClick, { capture: true, once: true });
    return () => window.removeEventListener("pointerdown", onFirstClick, { capture: true });
  }, []);

  return null;
}