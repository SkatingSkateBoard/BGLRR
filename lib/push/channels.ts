// lib/push/channels.ts
// Android notification channels. `sound` is a file name in android/app/src/main/res/raw (no .mp3).
// A channel without a sound uses the phone's default notification sound.
// Bump CHANNEL_VERSION whenever a channel's sound or importance changes: Android keeps the
// settings from the first time a channel is created on a phone.

export type AlarmChannel = { id: string; name: string; description: string; sound?: string };

const CHANNEL_VERSION = 'v2';
const id = (name: string) => `alarm_${name}_${CHANNEL_VERSION}`;

export const ANNOUNCEMENT_CHANNEL = `announcements_${CHANNEL_VERSION}`;

export const CHANNELS: AlarmChannel[] = [
  { id: id('universal'), name: 'Emergency alarm', description: 'Any emergency', sound: 'fire_alarm' },
  { id: id('fire'), name: 'Fire alarm', description: 'Fire emergencies', sound: 'fire_alarm' },
  { id: id('disaster'), name: 'Disaster alarm', description: 'Disaster emergencies', sound: 'accident_alarm' },
  { id: id('medical'), name: 'Medical alarm', description: 'Medical emergencies', sound: 'medical_alarm' },
  { id: id('missing'), name: 'Missing person alarm', description: 'Missing person reports', sound: 'missing_person_alarm' },
  { id: id('crime'), name: 'Crime alarm', description: 'Crime reports', sound: 'crime_alarm' },
  { id: ANNOUNCEMENT_CHANNEL, name: 'Announcements', description: 'Barangay announcements' },
];

const KNOWN = new Set<string>(CHANNELS.map((c) => c.id));

export function channelForCategory(category?: string | null): string {
  const channelId = id((category ?? '').toLowerCase());
  return KNOWN.has(channelId) ? channelId : id('universal');
}

export function soundForChannel(channelId: string): string | undefined {
  return CHANNELS.find((c) => c.id === channelId)?.sound;
}