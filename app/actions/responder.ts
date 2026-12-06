'use server';

// app/actions/responder.ts
// Server actions for the Responder PWA. Every action resolves the logged-in
// responder from the Supabase session; the client never passes a responder id.

import { revalidatePath } from 'next/cache';
import { AccessToken } from 'livekit-server-sdk';
import { createClient, createAdminClient } from '@/utils/supabase/server';

const DASHBOARD_PATH = '/pwa/responder/dashboard';
const PHOTO_BUCKET = 'emergency-photos';
const RESOLVED_BUCKET = 'resolved-photos';
const SIGNED_URL_TTL = 60 * 60; // 1 hour
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_NOTES_LENGTH = 5000;

const EMERGENCY_FIELDS =
  'id, resident_id, category, status, resident_description, photo_emergency, current_latitude, current_longitude, created_at, active_at, updated_at, responder_id';

export type EmergencyRow = {
  id: number;
  resident_id: number | null;
  category: string;
  status: string;
  resident_description: string | null;
  photo_emergency: string | null;
  current_latitude: number | null;
  current_longitude: number | null;
  created_at: string;
  active_at: string | null;
  updated_at: string | null;
  responder_id: number | null;
};

export type ActionResult<T extends object = {}> =
  | ({ success: true } & T)
  | { success: false; error: string };

type ResponderContext =
  | { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; responderId: number }
  | { ok: false; error: string };

const RESIDENT_FIELDS = 'id, first_name, middle_name,last_name, phone_number'; // replace with your real columns

export type AssignmentDetails = {
  operatorNotes: string | null;
  resident: { name: string; contact: string | null } | null;
};

export async function getAssignmentDetails(
  emergencyId: number
): Promise<ActionResult<{ details: AssignmentDetails }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;
  const admin = createAdminClient();

  const { data: req, error: reqErr } = await admin
    .from('tbl_emergency_req')
    .select('id, resident_id')
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving')
    .maybeSingle();

  if (reqErr) return { success: false, error: reqErr.message };
  if (!req) return { success: false, error: 'Not assigned to this emergency.' };

  const [resultRes, residentRes] = await Promise.all([
    admin
      .from('tbl_emergency_result')
      .select('operator_notes')
      .eq('emergency_req_id', emergencyId)
      .maybeSingle(),
    req.resident_id
      ? admin.from('tbl_resident').select(RESIDENT_FIELDS).eq('id', req.resident_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (resultRes.error) return { success: false, error: resultRes.error.message };
  if (residentRes.error) return { success: false, error: residentRes.error.message };

  const r = residentRes.data as
    | { first_name: string | null; last_name: string | null; contact_number: string | null }
    | null;

  const name = r ? [r.first_name, r.last_name].filter(Boolean).join(' ') : '';

  return {
    success: true,
    details: {
      operatorNotes: resultRes.data?.operator_notes ?? null,
      resident: r ? { name: name || 'Unnamed resident', contact: r.contact_number } : null,
    },
  };
}

/**
 * Resolves the tbl_responder row for the signed-in user.
 * ASSUMPTION: tbl_responder has a `user_id` (uuid) column matching auth.users.id.
 */
async function requireResponder(): Promise<ResponderContext> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: 'Not signed in.' };

  const { data: responder, error } = await supabase
    .from('tbl_responder')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !responder) {
    return { ok: false, error: 'No responder profile is linked to this account.' };
  }

  return { ok: true, supabase, responderId: responder.id as number };
}

/**
 * Converts a stored photo value into a bucket object path. Accepts either the
 * path itself or an older full URL that contains the bucket name.
 */
function toStoragePath(value: string): string {
  const marker = `/${PHOTO_BUCKET}/`;
  const idx = value.indexOf(marker);
  if (idx === -1) return value;
  return value.slice(idx + marker.length).split('?')[0];
}

/**
 * Replaces each row's photo_emergency with a short-lived signed URL. Signing uses
 * the admin client, so the bucket can stay private with no storage policy. Callers
 * must run the responder check before calling this.
 */
async function signPhotoUrls<T extends { photo_emergency: string | null }>(
  rows: T[]
): Promise<T[]> {
  const paths = rows.map((r) => (r.photo_emergency ? toStoragePath(r.photo_emergency) : null));
  const toSign = [...new Set(paths.filter((p): p is string => !!p))];
  if (toSign.length === 0) return rows;

  const admin = createAdminClient();
  const { data, error } = await admin.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(toSign, SIGNED_URL_TTL);

  if (error || !data) {
    console.error('[signPhotoUrls] Failed to sign:', error?.message);
    return rows.map((r) => ({ ...r, photo_emergency: null }));
  }

  const signed = new Map<string, string>();
  for (const d of data) {
    if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
  }

  return rows.map((r, i) => {
    const p = paths[i];
    return { ...r, photo_emergency: p ? signed.get(p) ?? null : null };
  });
}

/**
 * Standby queue (unclaimed, on-standby) plus this responder's current
 * 'resolving' assignment, if any. Photos are returned as signed URLs.
 */
export async function getStandbyAndActiveEmergencies(): Promise<
  ActionResult<{ standby: EmergencyRow[]; active: EmergencyRow | null }>
> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { supabase, responderId } = ctx;

  const [standbyRes, activeRes] = await Promise.all([
    supabase
      .from('tbl_emergency_req')
      .select(EMERGENCY_FIELDS)
      .eq('status', 'on-standby')
      .is('responder_id', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('tbl_emergency_req')
      .select(EMERGENCY_FIELDS)
      .eq('status', 'resolving')
      .eq('responder_id', responderId)
      .maybeSingle(),
  ]);

  const err = standbyRes.error ?? activeRes.error;
  if (err) return { success: false, error: err.message };

  const standby = await signPhotoUrls((standbyRes.data ?? []) as unknown as EmergencyRow[]);

  let active: EmergencyRow | null = null;
  if (activeRes.data) {
    const [signedActive] = await signPhotoUrls([activeRes.data as unknown as EmergencyRow]);
    active = signedActive;
  }

  return { success: true, standby, active };
}

/**
 * Atomically claims an on-standby emergency. The UPDATE only matches while the
 * row is still on-standby and unassigned, so two responders racing for the same
 * emergency cannot both succeed.
 */
export async function claimEmergency(
  emergencyId: number
): Promise<ActionResult<{ emergency: EmergencyRow }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;
  const admin = createAdminClient();

  // One active assignment per responder.
  const { count, error: countErr } = await admin
    .from('tbl_emergency_req')
    .select('id', { count: 'exact', head: true })
    .eq('responder_id', responderId)
    .eq('status', 'resolving');

  if (countErr) return { success: false, error: countErr.message };
  if ((count ?? 0) > 0) {
    return {
      success: false,
      error: 'You already have an active emergency. Resolve it before claiming another.',
    };
  }

  const now = new Date().toISOString();
  const { data, error } = await admin
    .from('tbl_emergency_req')
    .update({
      status: 'resolving',
      responder_id: responderId,
      active_at: now,
      updated_at: now,
    })
    .eq('id', emergencyId)
    .eq('status', 'on-standby')
    .is('responder_id', null)
    .select(EMERGENCY_FIELDS)
    .maybeSingle();

  if (error) return { success: false, error: error.message };
  if (!data) {
    return {
      success: false,
      error: 'This emergency was already claimed or is no longer on standby.',
    };
  }

  const [signed] = await signPhotoUrls([data as unknown as EmergencyRow]);

  revalidatePath(DASHBOARD_PATH);
  return { success: true, emergency: signed };
}

/**
 * Mints a LiveKit token for the responder, but only if this responder is
 * currently assigned to the emergency and it is still 'resolving'.
 */
export async function getResponderCallToken(
  emergencyId: number
): Promise<ActionResult<{ token: string; serverUrl: string; roomName: string }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { supabase, responderId } = ctx;

  const { data, error } = await supabase
    .from('tbl_emergency_req')
    .select('id')
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving')
    .maybeSingle();

  if (error) return { success: false, error: error.message };
  if (!data) {
    return {
      success: false,
      error: 'You are not assigned to this emergency, or it is no longer active.',
    };
  }

  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
  if (!apiKey || !apiSecret || !serverUrl) {
    return { success: false, error: 'LiveKit is not configured on the server.' };
  }

  const roomName = `emergency-${emergencyId}`;
  const at = new AccessToken(apiKey, apiSecret, {
    identity: `Responder-${responderId}`,
    name: `Responder ${responderId}`,
    ttl: '2h',
  });
  at.addGrant({
    room: roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });

  const token = await at.toJwt();
  return { success: true, token, serverUrl, roomName };
}

/**
 * Saves the responder's notes, optionally uploads a scene photo, and marks their
 * own assigned emergency as resolved. Setting status to 'resolved' is what ends
 * the resident's call, so it runs last: if an earlier step fails, the call stays
 * active and the responder can retry.
 */
export async function resolveEmergency(
  emergencyId: number,
  notes: string,
  photo?: File | null
): Promise<ActionResult<{ resolvedPhoto: string | null }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;

  const cleaned = notes.trim();
  if (cleaned.length > MAX_NOTES_LENGTH) {
    return { success: false, error: `Notes are too long (${MAX_NOTES_LENGTH} characters max).` };
  }

  const hasPhoto = !!photo && photo.size > 0;
  if (hasPhoto) {
    if (!photo.type.startsWith('image/')) {
      return { success: false, error: 'The file must be an image.' };
    }
    if (photo.size > MAX_PHOTO_BYTES) {
      return { success: false, error: 'Photo is too large (10 MB max).' };
    }
  }

  const admin = createAdminClient();
  const now = new Date().toISOString();

  // 1. Ownership check: this responder must hold this active emergency.
  const { data: owned, error: ownErr } = await admin
    .from('tbl_emergency_req')
    .select('id')
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving')
    .maybeSingle();

  if (ownErr) return { success: false, error: ownErr.message };
  if (!owned) {
    return {
      success: false,
      error: 'This emergency is not assigned to you or is no longer active.',
    };
  }

  // 2. Upload the photo, if one was taken. The random UUID keeps names unique.
  let resolvedPhoto: string | null = null;
  if (hasPhoto) {
    const ext = photo.type === 'image/png' ? 'png' : 'jpg';
    const path = `${responderId}/${emergencyId}-${crypto.randomUUID()}.${ext}`;
    const bytes = new Uint8Array(await photo.arrayBuffer());

    const { error: upErr } = await admin.storage
      .from(RESOLVED_BUCKET)
      .upload(path, bytes, { contentType: photo.type, upsert: false });

    if (upErr) return { success: false, error: `Photo upload failed: ${upErr.message}` };
    resolvedPhoto = path;
  }

  // 3. Save notes and photo path to the result row.
  const resultUpdate: Record<string, unknown> = {
    responder_notes: cleaned,
    resolved_by: responderId,
    resolved_at: now,
  };
  if (resolvedPhoto) resultUpdate.resolved_photo = resolvedPhoto;

  const { data: result, error: resultErr } = await admin
    .from('tbl_emergency_result')
    .update(resultUpdate)
    .eq('emergency_req_id', emergencyId)
    .select('id')
    .maybeSingle();

  if (resultErr) return { success: false, error: resultErr.message };
  if (!result) {
    return { success: false, error: 'No result record found for this emergency.' };
  }

  // 4. End the resident's call last.
  const { error: reqErr } = await admin
    .from('tbl_emergency_req')
    .update({ status: 'resolved', updated_at: now })
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving');

  if (reqErr) return { success: false, error: reqErr.message };

  revalidatePath(DASHBOARD_PATH);
  return { success: true, resolvedPhoto };
}

/**
 * Driving route from the responder's position to the resident's pin.
 * Calculated on the server so the ORS API key never reaches the browser.
 * Only the assigned responder of a 'resolving' emergency can request it.
 */
export async function getRouteToResident(
  emergencyId: number,
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): Promise<ActionResult<{ coords: [number, number][]; distanceM: number }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { supabase, responderId } = ctx;

  const validPoint = (p: { lat: number; lng: number }) =>
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180;

  if (!validPoint(from) || !validPoint(to)) {
    return { success: false, error: 'Invalid coordinates.' };
  }

  const { data, error } = await supabase
    .from('tbl_emergency_req')
    .select('id')
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving')
    .maybeSingle();

  if (error) return { success: false, error: error.message };
  if (!data) {
    return {
      success: false,
      error: 'You are not assigned to this emergency, or it is no longer active.',
    };
  }

  const apiKey = process.env.HEIGIT_KEY;
  if (!apiKey) return { success: false, error: 'Routing is not configured on the server.' };

  let res: Response;
  try {
    res = await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson', {
      method: 'POST',
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
      },
      // ORS takes [longitude, latitude], the reverse of Leaflet.
      body: JSON.stringify({
        coordinates: [
          [from.lng, from.lat],
          [to.lng, to.lat],
        ],
      }),
      cache: 'no-store',
    });
  } catch {
    return { success: false, error: 'Routing service is unreachable. Check the connection.' };
  }

  if (!res.ok) {
    const body = await res.text();
    console.error('ORS error', res.status, body);
    return { success: false, error: `Routing service error (${res.status}). Try again.` };
  }

  const json = await res.json();
  const feature = json?.features?.[0];
  const line = feature?.geometry?.coordinates;
  const distanceM = feature?.properties?.summary?.distance;

  if (!Array.isArray(line) || typeof distanceM !== 'number') {
    return { success: false, error: 'No route found between these points.' };
  }

  // Convert [lng, lat] back to [lat, lng] for Leaflet.
  const coords = line.map(([lng, lat]: [number, number]) => [lat, lng] as [number, number]);

  return { success: true, coords, distanceM };
}