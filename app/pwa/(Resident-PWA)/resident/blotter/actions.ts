"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { getCurrentResidentId } from "@/app/actions/helpers"; // adjust to your auth helper

// Must match the <option> values in the form.
const BLOTTER_TYPES = [
  "Community concern",
  "Neighbor dispute",
  "Noise complaint",
  "Safety issue",
  "Property issue",
  "Other",
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type SubmitBlotterInput = {
  concernType: string;
  concern: string;
  location: string;
  requestedHelp: string;
  requestedDate: string; // YYYY-MM-DD, the day the resident wants to visit
};

export type SubmitBlotterResult =
  | { ok: true; id: number }
  | { ok: false; error: string };

export type MyBlotterRow = {
  id: number;
  blotter_type: string;
  appointment_date: string | null; // requested day while pending, confirmed day once scheduled
  appointment_time: string | null; // set by the operator
  blotter_status: "pending" | "scheduled" | "rejected" | "completed";
  rejection_reason: string | null;
  created_at: string;
};

export type MyBlottersResult =
  | { success: true; data: MyBlotterRow[] }
  | { success: false; error: string };

// Today's date in Manila, as YYYY-MM-DD.
function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

export async function submitBlotterReport(
  input: SubmitBlotterInput,
): Promise<SubmitBlotterResult> {
  const residentId = await getCurrentResidentId();
  if (!residentId) {
    return { ok: false, error: "Please log in again." };
  }

  if (!BLOTTER_TYPES.includes(input.concernType)) {
    return { ok: false, error: "Please select a valid blotter type." };
  }
  if (!input.concern || !input.requestedHelp) {
    return { ok: false, error: "Please fill in all required fields." };
  }
  if (!DATE_RE.test(input.requestedDate)) {
    return { ok: false, error: "Please select a visit date." };
  }
  if (input.requestedDate < manilaToday()) {
    return { ok: false, error: "Please select an available visit date." };
  }

  const supabase = await createClient();

  const { data: blocked, error: blockedError } = await supabase
    .from("blotter_dates_unavailable")
    .select("date")
    .eq("date", input.requestedDate)
    .maybeSingle();

  if (blockedError) {
    console.error("Blocked date check failed:", blockedError.message);
    return { ok: false, error: "Could not check availability. Please try again." };
  }
  if (blocked) {
    return { ok: false, error: "That date is not available. Please pick another day." };
  }

  const { data, error } = await supabase
    .from("tbl_appointment_blotter")
    .insert({
      resident_id: residentId,
      blotter_type: input.concernType,
      description: input.concern,
      location: input.location || null,
      requested_help: input.requestedHelp,
      appointment_date: input.requestedDate, // requested day until the operator schedules
      appointment_time: null, // set by the operator
      blotter_status: "pending",
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Blotter insert failed:", error);
    return { ok: false, error: "The report could not be submitted. Please try again." };
  }

  revalidatePath("/pwa/resident/dashboard");
  return { ok: true, id: data.id };
}

/** The signed-in resident's own blotter reports, newest first. */
export async function getMyBlottersAction(): Promise<MyBlottersResult> {
  const residentId = await getCurrentResidentId();
  if (!residentId) {
    return { success: false, error: "Please log in again." };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("tbl_appointment_blotter")
    .select(
      "id, blotter_type, appointment_date, appointment_time, blotter_status, rejection_reason, created_at",
    )
    .eq("resident_id", residentId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Load resident blotters failed:", error.message);
    return { success: false, error: "Could not load your requests." };
  }

  return { success: true, data: (data ?? []) as MyBlotterRow[] };
}