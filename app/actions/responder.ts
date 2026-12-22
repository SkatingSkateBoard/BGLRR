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

export type MyIncident = {
  emergency: EmergencyRow;
  role: 'lead' | 'backup';
  myStatus: 'en_route' | 'on_scene';
  arrivedAt: string | null;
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
 * Everything the responder dashboard needs in one call:
 * - standby: unclaimed incidents this responder can lead
 * - assistable: claimed incidents this responder can join as a backup
 * - mine: the one active incident this responder is on, with their role
 * While a responder is on an incident, the standby and assistable lists are empty.
 */
export async function getResponderDashboard(): Promise<
  ActionResult<{ standby: EmergencyRow[]; assistable: EmergencyRow[]; mine: MyIncident | null }>
> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;
  const admin = createAdminClient();

  // Which incident, if any, is this responder on right now?
  const { data: joinRow, error: joinErr } = await admin
    .from('tbl_emergency_responders')
    .select('emergency_req_id, status, arrived_at')
    .eq('responder_id', responderId)
    .in('status', ['en_route', 'on_scene'])
    .maybeSingle();

  if (joinErr) return { success: false, error: joinErr.message };

  const [standbyRes, assistRes, mineRes] = await Promise.all([
    admin
      .from('tbl_emergency_req')
      .select(EMERGENCY_FIELDS)
      .eq('status', 'on-standby')
      .is('responder_id', null)
      .order('created_at', { ascending: false }),
    admin
      .from('tbl_emergency_req')
      .select(EMERGENCY_FIELDS)
      .eq('status', 'resolving')
      .not('responder_id', 'is', null)
      .order('created_at', { ascending: false }),
    joinRow
      ? admin
          .from('tbl_emergency_req')
          .select(EMERGENCY_FIELDS)
          .eq('id', joinRow.emergency_req_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  const err = standbyRes.error ?? assistRes.error ?? mineRes.error;
  if (err) return { success: false, error: err.message };

  const myEmergency = (mineRes.data as unknown as EmergencyRow | null) ?? null;
  let mine: MyIncident | null = null;

  if (joinRow && myEmergency && myEmergency.status === 'resolving') {
    const [signed] = await signPhotoUrls([myEmergency]);
    mine = {
      emergency: signed,
      role: myEmergency.responder_id === responderId ? 'lead' : 'backup',
      myStatus: joinRow.status as 'en_route' | 'on_scene',
      arrivedAt: joinRow.arrived_at ?? null,
    };
  }

  // One incident at a time: hide the lists while this responder is on one.
  if (mine) {
    return { success: true, standby: [], assistable: [], mine };
  }

  const assistableRows = ((assistRes.data ?? []) as unknown as EmergencyRow[]).filter(
    (r) => r.responder_id !== responderId
  );

  const [standby, assistable] = await Promise.all([
    signPhotoUrls((standbyRes.data ?? []) as unknown as EmergencyRow[]),
    signPhotoUrls(assistableRows),
  ]);

  return { success: true, standby, assistable, mine: null };
}

/**
 * Joins an emergency through the respond_to_incident RPC. The database decides
 * the role: true means this responder is the Lead (tbl_emergency_req.responder_id),
 * false means they joined as a Backup (a row in tbl_emergency_responders).
 * The responder ID always comes from the session, never from the client.
 */
export async function claimOrAssist(
  emergencyId: number
): Promise<ActionResult<{ isLead: boolean; emergencyId: number }>> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;
  const admin = createAdminClient();

  const { data, error } = await admin.rpc('respond_to_incident', {
    p_emergency_req_id: emergencyId,
    p_responder_id: responderId,
  });

  if (error) {
    // Two different unique rules can fire here; check which one by name.
    if (error.message.includes('one_active_incident_per_responder')) {
      return {
        success: false,
        error: 'You already have an active incident. Clear it before joining another.',
      };
    }
    return { success: false, error: error.message };
  }

  if (typeof data !== 'boolean') {
    return { success: false, error: 'Unexpected response from dispatch.' };
  }

  revalidatePath(DASHBOARD_PATH);
  return { success: true, isLead: data, emergencyId };
}

/**
 * Mints a LiveKit token for the responder, but only if this responder is
 * currently the lead on the emergency and it is still 'resolving'.
 * Backups never get a token.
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
      error: 'You are not the lead on this emergency, or it is no longer active.',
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
 * Saves the lead's notes, optionally uploads a scene photo, and marks the emergency
 * as resolved. Only the lead can resolve. Setting status to 'resolved' is what ends
 * the resident's call, so it runs last: if an earlier step fails, the call stays
 * active and the lead can retry.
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

  // 1. Ownership check: this responder must be the lead on this active emergency.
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
      error: 'This emergency is not assigned to you as lead or is no longer active.',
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

  // 4. End the resident's call.
  const { error: reqErr } = await admin
    .from('tbl_emergency_req')
    .update({ status: 'resolved', updated_at: now })
    .eq('id', emergencyId)
    .eq('responder_id', responderId)
    .eq('status', 'resolving');

  if (reqErr) return { success: false, error: reqErr.message };

  // 5. Clear everyone still on the incident. The emergency is already resolved,
  // so a failure here is logged instead of shown as an error the lead would retry.
  const { error: clearErr } = await admin
    .from('tbl_emergency_responders')
    .update({ status: 'cleared', cleared_at: now })
    .eq('emergency_req_id', emergencyId)
    .in('status', ['en_route', 'on_scene']);

  if (clearErr) {
    console.error('[resolveEmergency] failed to clear responders:', clearErr.message);
  }

  revalidatePath(DASHBOARD_PATH);
  return { success: true, resolvedPhoto };
}

/**
 * Lets a backup step back from an incident. The lead can't abort: they stay
 * until the emergency is resolved. arrived_at is left as it was, so it stays
 * null if the backup never arrived.
 */
export async function abortAssignment(emergencyId: number): Promise<ActionResult> {
  const ctx = await requireResponder();
  if (!ctx.ok) return { success: false, error: ctx.error };
  const { responderId } = ctx;
  const admin = createAdminClient();

  const { data: req, error: reqErr } = await admin
    .from('tbl_emergency_req')
    .select('responder_id')
    .eq('id', emergencyId)
    .maybeSingle();

  if (reqErr) return { success: false, error: reqErr.message };
  if (req?.responder_id === responderId) {
    return {
      success: false,
      error: 'The lead responder cannot abort. Stay on the call until the emergency is resolved.',
    };
  }

  const { data, error } = await admin
    .from('tbl_emergency_responders')
    .update({ status: 'aborted', cleared_at: new Date().toISOString() })
    .eq('emergency_req_id', emergencyId)
    .eq('responder_id', responderId)
    .in('status', ['en_route', 'on_scene'])
    .select('id')
    .maybeSingle();

  if (error) return { success: false, error: error.message };
  if (!data) return { success: false, error: 'You are not on an active incident.' };

  revalidatePath(DASHBOARD_PATH);
  return { success: true };
}

/**
 * Driving route from the responder's position to the resident's pin.
 * Calculated on the server so the ORS API key never reaches the browser.
 * Only the lead of a 'resolving' emergency can request it.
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
      error: 'You are not the lead on this emergency, or it is no longer active.',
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