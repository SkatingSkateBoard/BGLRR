"use server";

import { createClient, createAdminClient } from "@/utils/supabase/server";

export type Point = { lat: number; lng: number };

export type OperatorCallSummary = {
  requestId: number;
  category: string;
  status: string | null;
  createdAt: string | null;
  residentDescription: string | null;
  isPinned: boolean;
  reporter: Point | null; // resident GPS at report time
  currentLocation: Point | null; // resident GPS at last update
  pinned: Point | null; // set only when isPinned is true
  claimed: boolean;
  hasClip: boolean;
  responder: { name: string; branch: string | null } | null;
  caller: {
    name: string;
    age: number | null;
    phone: string | null;
    hasPermanentAddress: boolean | null;
    currentAddress: string | null;
  } | null;
  medical: {
    hasHistory: boolean;
    description: string | null;
    emergencyPerson: string | null;
    emergencyContactNumber: string | null;
  } | null;
  warnings: string[]; // queries that failed, shown on the page for debugging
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
    const warnings: string[] = [];

    const { data: req, error: reqError } = await admin
      .from("tbl_emergency_req")
      .select(
        "id, category, status, created_at, resident_description, resident_id, responder_id, isPinned, emergency_clip , initial_latitude, initial_longitude, pinned_latitude, pinned_longitude, current_latitude, current_longitude"
      )
      .eq("id", requestId)
      .single();

    if (reqError || !req) {
      return { success: false, error: reqError?.message ?? "Emergency not found." };
    }

    const { data: resident, error: residentError } = await admin
      .from("tbl_resident")
      .select("first_name, middle_name, last_name, suffix, age, phone_number")
      .eq("id", req.resident_id)
      .maybeSingle();
    if (residentError) warnings.push(`Resident: ${residentError.message}`);
    else if (!resident) warnings.push(`No resident row found for id ${req.resident_id}.`);

    const { data: address, error: addressError } = await admin
      .from("address_info")
      .select("current_address, has_permanent_address")
      .eq("resident_id", req.resident_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (addressError) warnings.push(`Address: ${addressError.message}`);

    const { data: medical, error: medicalError } = await admin
      .from("medical_info")
      .select("has_history, medical_description, emergency_person, emergency_contact_number")
      .eq("resident_id", req.resident_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (medicalError) warnings.push(`Medical: ${medicalError.message}`);

    let responder: {
      first_name: string | null;
      middle_name: string | null;
      surname: string | null;
      branch: string | null;
    } | null = null;

    if (req.responder_id != null) {
      const { data, error: responderError } = await admin
        .from("tbl_responder")
        .select("first_name, middle_name, surname, branch")
        .eq("id", req.responder_id)
        .maybeSingle();
      if (responderError) warnings.push(`Responder: ${responderError.message}`);
      responder = data;
    }

    const reporter =
      req.initial_latitude != null && req.initial_longitude != null
        ? { lat: Number(req.initial_latitude), lng: Number(req.initial_longitude) }
        : null;

    const pinnedPoint =
      req.isPinned && req.pinned_latitude != null && req.pinned_longitude != null
        ? { lat: Number(req.pinned_latitude), lng: Number(req.pinned_longitude) }
        : null;
    const currentLocation =
    req.current_latitude != null &&
    req.current_longitude != null &&
    Number(req.current_latitude) !== 0 &&
    Number(req.current_longitude) !== 0
      ? { lat: Number(req.current_latitude), lng: Number(req.current_longitude) }
      : null;


    const caller = resident
      ? {
          name:
            joinName(resident.first_name, resident.middle_name, resident.last_name, resident.suffix) ||
            "Unknown",
          age: resident.age ?? null,
          phone: resident.phone_number ?? null,
          hasPermanentAddress: address?.has_permanent_address ?? null,
          currentAddress: address?.current_address ?? null,
        }
      : null;

    if (warnings.length) console.warn("getOperatorCallSummary warnings:", warnings);

    return {
      success: true,
      data: {
        requestId: req.id,
        category: req.category,
        status: req.status ?? null,
        createdAt: req.created_at,
        residentDescription: req.resident_description,
        isPinned: !!req.isPinned,
        hasClip: !!req.emergency_clip,
        reporter,
        currentLocation,
        pinned: pinnedPoint,
        claimed: req.responder_id != null,
        responder: responder
          ? {
              name: joinName(responder.first_name, responder.middle_name, responder.surname) || "Unknown",
              branch: responder.branch,
            }
          : null,
        caller,
        medical: medical
          ? {
              hasHistory: !!medical.has_history,
              description: medical.medical_description ?? null,
              emergencyPerson: medical.emergency_person ?? null,
              emergencyContactNumber: medical.emergency_contact_number ?? null,
            }
          : null,
        warnings,
      },
    };
  } catch (err: any) {
    console.error("getOperatorCallSummary error:", err);
    return { success: false, error: err?.message || "Unknown error." };
  }
}