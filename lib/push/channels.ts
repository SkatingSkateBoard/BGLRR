// lib/push/channels.ts
// Android notification channels. `sound` is a file name in android/app/src/main/res/raw (no .mp3).
// A channel without a sound uses the phone's default notification sound.

export type AlarmChannel = { id: string; name: string; description: string; sound?: string };

export const ANNOUNCEMENT_CHANNEL = 'announcements';

export const CHANNELS: AlarmChannel[] = [
  { id: 'alarm_universal', name: 'Emergency alarm', description: 'Any emergency', sound: 'fire_alarm' },
  { id: 'alarm_fire', name: 'Fire alarm', description: 'Fire emergencies', sound: 'fire_alarm' },
  { id: 'alarm_disaster', name: 'Disaster alarm', description: 'Disaster emergencies', sound: 'accident_alarm' },
  { id: 'alarm_medical', name: 'Medical alarm', description: 'Medical emergencies', sound: 'medical_alarm' },
  { id: 'alarm_missing', name: 'Missing person alarm', description: 'Missing person reports', sound: 'missing_person_alarm' },
  { id: 'alarm_crime', name: 'Crime alarm', description: 'Crime reports', sound: 'crime_alarm' },
  { id: ANNOUNCEMENT_CHANNEL, name: 'Announcements', description: 'Barangay announcements' },
];

const KNOWN = new Set<string>(CHANNELS.map((c) => c.id));

export function channelForCategory(category?: string | null): string {
  const id = `alarm_${(category ?? '').toLowerCase()}`;
  return KNOWN.has(id) ? id : 'alarm_universal';
}

export function soundForChannel(channelId: string): string | undefined {
  return CHANNELS.find((c) => c.id === channelId)?.sound;
}