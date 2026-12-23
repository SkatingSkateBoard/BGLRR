// lib/push/channels.ts
// Android alarm channels. `sound` is the file name in android/app/src/main/res/raw (no .mp3).

export const CHANNELS = [
  { id: 'alarm_universal', name: 'Emergency alarm', description: 'Any emergency', sound: 'UNIVERSAL_FILE_NAME' },
  { id: 'alarm_fire', name: 'Fire alarm', description: 'Fire emergencies', sound: 'fire_alarm' },
  { id: 'alarm_disaster', name: 'Disaster alarm', description: 'Disaster emergencies', sound: 'accident_alarm' },
  { id: 'alarm_medical', name: 'Medical alarm', description: 'Medical emergencies', sound: 'medical_alarm' },
  { id: 'alarm_missing', name: 'Missing person alarm', description: 'Missing person reports', sound: 'missing_person_alarm' },
  { id: 'alarm_crime', name: 'Crime alarm', description: 'Crime reports', sound: 'crime_alarm' },
] as const;

const KNOWN = new Set<string>(CHANNELS.map((c) => c.id));

export function channelForCategory(category?: string | null): string {
  const id = `alarm_${(category ?? '').toLowerCase()}`;
  return KNOWN.has(id) ? id : 'alarm_universal';
}

export function soundForChannel(channelId: string): string {
  return CHANNELS.find((c) => c.id === channelId)?.sound ?? 'UNIVERSAL_FILE_NAME';
}