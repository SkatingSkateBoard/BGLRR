// lib/push/channels.ts
// Android alarm channels. Each channel has its own sound (raw resource name).
// Shared by the server (which picks a channel) and the app (which creates them).

export const CHANNELS = [
  { id: 'alarm_universal', name: 'Emergency alarm', description: 'Any emergency' },
  { id: 'alarm_fire', name: 'Fire alarm', description: 'Fire emergencies' },
  { id: 'alarm_disaster', name: 'Disaster alarm', description: 'Disaster emergencies' },
  { id: 'alarm_medical', name: 'Medical alarm', description: 'Medical emergencies' },
  { id: 'alarm_missing', name: 'Missing person alarm', description: 'Missing person reports' },
  { id: 'alarm_crime', name: 'Crime alarm', description: 'Crime reports' },
] as const;

const KNOWN = new Set<string>(CHANNELS.map((c) => c.id));

export function channelForCategory(category?: string | null): string {
  const id = `alarm_${(category ?? '').toLowerCase()}`;
  return KNOWN.has(id) ? id : 'alarm_universal';
}