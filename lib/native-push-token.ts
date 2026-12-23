// lib/native-push-token.ts
// Keeps this phone's FCM token in memory so logout can remove only this device.

let deviceToken: string | null = null;

export function setDeviceToken(token: string) {
  deviceToken = token;
}

export function getDeviceToken(): string | null {
  return deviceToken;
}