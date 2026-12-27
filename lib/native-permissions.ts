// lib/native-permissions.ts
// Shared permission checks for the responder and resident screens. Works on the APK and in the browser.

import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';

export type Perm = 'granted' | 'denied' | 'prompt' | 'unsupported';

export type LocationAndMic = {
  location: Perm;
  microphone: Perm;
  // False when the phone's own location service (GPS) is switched off. Only checked on the APK.
  locationServices: boolean;
};

// Reads location and microphone. On the APK this asks Android directly, so it sees the app's own grant.
// In the browser it asks the browser.
export async function readLocationAndMic(): Promise<LocationAndMic> {
  if (Capacitor.isNativePlatform()) {
    const p = await AlarmChannels.getPermissions().catch(() => null);
    return {
      // On the APK, anything not granted shows as "Turn on". Tapping it asks Android,
      // or opens BGLRR's permission page if Android refuses.
      location: p?.location === 'granted' ? 'granted' : 'prompt',
      microphone: p?.microphone === 'granted' ? 'granted' : 'prompt',
      locationServices: p?.locationServices ?? true,
    };
  }

  const query = async (name: PermissionName): Promise<Perm> => {
    const r = await navigator.permissions?.query({ name }).catch(() => null);
    return r ? (r.state as Perm) : 'prompt';
  };
  const [location, microphone] = await Promise.all([
    query('geolocation'),
    query('microphone' as PermissionName),
  ]);
  return { location, microphone, locationServices: true };
}

// Location failures: denied (blocked), unavailable (phone location is off), or timeout.
export function geoFailure(err: GeolocationPositionError): 'denied' | 'unavailable' | 'timeout' {
  if (err.code === err.PERMISSION_DENIED) return 'denied';
  if (err.code === err.POSITION_UNAVAILABLE) return 'unavailable';
  return 'timeout';
}

// Microphone failures: denied (blocked), no microphone, busy (another app has it), or other.
export function mediaFailure(err: unknown): 'denied' | 'no-device' | 'busy' | 'other' {
  const name = (err as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-device';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return 'other';
}