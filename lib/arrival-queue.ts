// lib/responder/arrival-queue.ts
// Keeps a detected arrival on this device until the server has accepted it.

export type PendingArrival = { emergencyId: number; arrivedAt: string };

const KEY = (id: number) => `responder-arrival-${id}`;

export function savePendingArrival(p: PendingArrival) {
  localStorage.setItem(KEY(p.emergencyId), JSON.stringify(p));
}

export function loadPendingArrival(emergencyId: number): PendingArrival | null {
  try {
    const raw = localStorage.getItem(KEY(emergencyId));
    return raw ? (JSON.parse(raw) as PendingArrival) : null;
  } catch {
    return null;
  }
}

export function clearPendingArrival(emergencyId: number) {
  localStorage.removeItem(KEY(emergencyId));
}