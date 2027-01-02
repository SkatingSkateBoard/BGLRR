// lib/push/emergency-message.ts
// One place that writes the alert text, so the app, the web and the overlay say the same thing.
// Each part is its own labelled line. The Android overlay and the PWA popup show the same labels.

export type EmergencyMessageInput = {
  id: number | string;
  category?: string | null;
  resident_description?: string | null;
  location_label?: string | null;
  operator_notes?: string | null;
  responder_notes?: string | null;
};

const PART_LIMIT = 400;

function clip(text: string, max = PART_LIMIT) {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Same label order everywhere: resident, operator, responder, location.
function contextLines(e: EmergencyMessageInput): string[] {
  const lines: string[] = [];

  const said = e.resident_description?.trim();
  if (said) lines.push(`Resident description: ${clip(said)}`);

  const notes = e.operator_notes?.trim();
  if (notes) lines.push(`Operator notes: ${clip(notes)}`);

  const responder = e.responder_notes?.trim();
  if (responder) lines.push(`Responder notes: ${clip(responder)}`);

  const place = e.location_label?.trim();
  if (place) lines.push(`Approx. Location: ${clip(place)}`);

  return lines;
}

// Standby alert to every responder.
export function buildResponderAlert(e: EmergencyMessageInput) {
  const category = (e.category || 'EMERGENCY').toUpperCase();
  const title = `🚨 ${category} · Request #${e.id}`;

  const lines = contextLines(e);
  lines.push('Nobody has claimed this yet. Tap to claim.');

  return { title, body: lines.join('\n') };
}

// Backup alert to every responder. The lead's note is passed as responder_notes.
export function buildBackupAlert(e: EmergencyMessageInput) {
  const title = `🆘 Backup needed · Request #${e.id}`;

  const lines = contextLines(e);
  lines.push('Tap to respond.');

  return { title, body: lines.join('\n') };
}