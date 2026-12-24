// lib/native-gps.ts
// Android only: runs a background location watcher (foreground service) and re-publishes
// each fix as a window event that the live-location hooks listen for.
// The watcher should run only while the responder is on an incident (lead or backup).

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export const NATIVE_FIX_EVENT = 'bglrr-native-fix';

let watcherId: string | null = null;
let starting: Promise<void> | null = null;

// Starts the watcher. Safe to call repeatedly; only one watcher runs at a time.
export function startNativeGps(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  if (!starting) {
    starting = (async () => {
      if (watcherId) return;
      watcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: 'BGLRR is sharing your location',
          backgroundMessage: 'Your location is shared with your team while you are on an incident.',
          requestPermissions: true,
          stale: false,
          distanceFilter: 5,
        },
        (location, error) => {
          if (error || !location) return;
          window.dispatchEvent(
            new CustomEvent(NATIVE_FIX_EVENT, {
              detail: {
                lat: location.latitude,
                lng: location.longitude,
                accuracy: location.accuracy ?? null,
                ts: Date.now(),
              },
            })
          );
        }
      );
    })().catch((err) => {
      starting = null;
      throw err;
    });
  }
  return starting;
}

// Stops the watcher. Used on step back, resolve, logout, and when the dashboard unmounts.
export async function stopNativeGps(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  // Let an in-flight start finish first so its watcher id is known and can be removed.
  if (starting) await starting.catch(() => {});
  starting = null;
  if (watcherId) {
    const id = watcherId;
    watcherId = null;
    await BackgroundGeolocation.removeWatcher({ id });
  }
}
