"use server";

import { createClient, createAdminClient } from "@/utils/supabase/server";

export type Point = { lat: number; lng: number };

export type OperatorCallSummary = {
  requestId: number;
  category: string;
  createdAt: string | null;
  residentDescription: string | null;
  photoUrl: string | null;
  isPinned: boolean;
  reporter: Point | null; // resident GPS at report time
  pinned: Point | null; // set only when isPinned is true
  claimed: boolean;
  responder: { name: string; branch: string | null } | null;
  caller: {
    name: string;
    age: number | null;
    phone: string | null;
    hasPermanentAddress: boolean | null;
    currentAddress: string | null;
  } | null;
};

type Result =
  | { success: true; data: OperatorCallSummary }
  | { success: false; error: string };

function joinName(...parts: (string | null | undefined)[]) {
  return parts
    .map((p) => (p ?? "").trim())
    .filter((p) => p.length > 0)
    .join(" ");
}

export async function getOperatorCallSummary(requestId: number): Promise<Result> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    // TODO: operator role check against tbl_operator.user_id.
    if (userError || !user) return { success: false, error: "Not authenticated." };

    const admin = await createAdminClient();

    const { data: req, error: reqError } = await admin
      .from("tbl_emergency_req")
      .select(
        "id, category, created_at, resident_description, photo_emergency, resident_id, responder_id, isPinned, initial_latitude, initial_longitude, pinned_latitude, pinned_longitude"
      )
      .eq("id", requestId)
      .single();

    if (reqError || !req) {
      return { success: false, error: reqError?.message ?? "Emergency not found." };
    }

    const { data: resident } = await admin
      .from("tbl_resident")
      .select("first_name, middle_name, last_name, suffix, age, phone_number")
      .eq("id", req.resident_id)
      .maybeSingle();

    const { data: address } = await admin
      .from("address_info")
      .select("current_address, has_permanent_address")
      .eq("resident_id", req.resident_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let responder: {
      first_name: string | null;
      middle_name: string | null;
      surname: string | null;
      branch: string | null;
    } | null = null;

    if (req.responder_id != null) {
      const { data } = await admin
        .from("tbl_responder")
        .select("first_name, middle_name, surname, branch")
        .eq("id", req.responder_id)
        .maybeSingle();
      responder = data;
    }

    let photoUrl: string | null = null;
    if (req.photo_emergency) {
      const { data: signed } = await admin.storage
        .from("emergency-photos")
        .createSignedUrl(req.photo_emergency, 60 * 60);
      photoUrl = signed?.signedUrl ?? null;
    }

    const reporter =
      req.initial_latitude != null && req.initial_longitude != null
        ? { lat: Number(req.initial_latitude), lng: Number(req.initial_longitude) }
        : null;

    const pinned =
      req.isPinned && req.pinned_latitude != null && req.pinned_longitude != null
        ? { lat: Number(req.pinned_latitude), lng: Number(req.pinned_longitude) }
        : null;

    const caller = resident
      ? {
          name: joinName(resident.first_name, resident.middle_name, resident.last_name, resident.suffix) || "Unknown",
          age: resident.age ?? null,
          phone: resident.phone_number ?? null,
          hasPermanentAddress: address?.has_permanent_address ?? null,
          currentAddress: address?.current_address ?? null,
        }
      : null;

    return {
      success: true,
      data: {
        requestId: req.id,
        category: req.category,
        createdAt: req.created_at,
        residentDescription: req.resident_description,
        photoUrl,
        isPinned: !!req.isPinned,
        reporter,
        pinned,
        claimed: req.responder_id != null,
        responder: responder
          ? {
              name: joinName(responder.first_name, responder.middle_name, responder.surname) || "Unknown",
              branch: responder.branch,
            }
          : null,
        caller,
      },
    };
  } catch (err: any) {
    console.error("getOperatorCallSummary error:", err);
    return { success: false, error: err?.message || "Unknown error." };
  }
}