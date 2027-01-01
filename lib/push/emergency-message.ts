// lib/push/emergency-message.ts
// One place that writes the responder alert text, so the app and the web say the same thing.

export type EmergencyMessageInput = {
  id: number | string;
  category?: string | null;
  resident_description?: string | null;
  location_label?: string | null;
  operator_notes?: string | null;
};

const PART_LIMIT = 120;

function clip(text: string, max = PART_LIMIT) {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Title: category and request number.
// Body: each part labelled, so it is clear who said what.
export function buildResponderAlert(e: EmergencyMessageInput) {
  const category = (e.category || 'EMERGENCY').toUpperCase();
  const title = `🚨 ${category} · Request #${e.id}`;

  const parts: string[] = [];

  const said = e.resident_description?.trim();
  if (said) parts.push(`Resident said: "${clip(said)}"`);

  const notes = e.operator_notes?.trim();
  if (notes) parts.push(`Operator: ${clip(notes)}`);

  const place = e.location_label?.trim();
  if (place) parts.push(`Location: ${clip(place)}`);

  parts.push('Nobody has claimed this yet. Tap to claim.');

  return { title, body: parts.join(' · ') };
}