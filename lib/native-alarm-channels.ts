// lib/native-alarm-channels.ts
// Bridge to the native AlarmChannels plugin (Android only).

import { registerPlugin } from '@capacitor/core';

export type ChannelSpec = {
  id: string;
  name: string;
  description: string;
  sound?: string;
  alarm: boolean;
};

export type NativePermissions = {
  location: 'granted' | 'denied';
  microphone: 'granted' | 'denied';
  // False when the phone's own location service (GPS) is switched off.
  locationServices: boolean;
};

export interface AlarmChannelsPlugin {
  createChannels(options: { channels: ChannelSpec[] }): Promise<void>;
  openChannelSettings(options: { channelId: string }): Promise<void>;
  openAppSettings(): Promise<void>;
  openAppNotificationSettings(): Promise<void>;
  openLocationSettings(): Promise<void>;
  openFullScreenSettings(): Promise<void>;
  canUseFullScreen(): Promise<{ allowed: boolean }>;
  getPermissions(): Promise<NativePermissions>;
  getRingerMode(): Promise<{ mode: 'sound' | 'vibrate' | 'silent' }>;
  openSoundSettings(): Promise<void>;
}

export const AlarmChannels = registerPlugin<AlarmChannelsPlugin>('AlarmChannels');