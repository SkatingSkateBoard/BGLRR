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

export interface AlarmChannelsPlugin {
  createChannels(options: { channels: ChannelSpec[] }): Promise<void>;
  openChannelSettings(options: { channelId: string }): Promise<void>;
}

export const AlarmChannels = registerPlugin<AlarmChannelsPlugin>('AlarmChannels');