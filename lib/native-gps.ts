// lib/native-gps.ts
// Android only: runs a background location watcher (foreground service) and re-publishes
// each fix as a window event that the live-location hooks listen for.

import { Capacitor, registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

export const NATIVE_FIX_EVENT = 'bglrr-native-fix';

let watcherId: string | null = null;

export async function startNativeGps() {
  if (!Capacitor.isNativePlatform() || watcherId) return;

  watcherId = await BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: 'BGLRR is sharing your location',
      backgroundMessage: 'Your location is shared while you are on duty or in an emergency.',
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
}