"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { SLOT_TIMES, DATE_RE } from "@/app/actions/blotter-constants";

export type BlotterStatus = "pending" | "scheduled" | "rejected" | "completed" | "expired";

export interface BlotterResident {
  first_name: string;
  last_name: string;
  phone_number: string;
}

export interface BlotterRow {
  id: number;
  resident_id: string;
  description: string | null;
  appointment_date: string | null; // YYYY-MM-DD: requested day while pending, confirmed day once scheduled
  appointment_time: string | null; // HH:MM, set by the operator
  reviewed_by: number | null;
  blotter_status: BlotterStatus;
  rejection_reason: string | null;
  created_at: string;
  resident?: BlotterResident | null;
}

export type ActionResult<T = BlotterRow> =
  | { success: true; data: T }
  | { success: false; error: string };

type OperatorAuth =
  | { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; operatorId: number }
  | { ok: false; error: string };

const BLOTTER_COLUMNS = `
  id,
  resident_id,
  description,
  appointment_date,
  appointment_time,
  reviewed_by,
  blotter_status,
  rejection_reason,
  created_at
`;

const BLOTTER_WITH_RESIDENT = `
  ${BLOTTER_COLUMNS},
  resident:tbl_resident(first_name, last_name, phone_number)
`;

/** Normalizes the joined resident, which Supabase may return as an array. */
function normalizeRows(data: unknown[] | null): BlotterRow[] {
  const rows = (data ?? []) as Array<
    Omit<BlotterRow, "resident"> & {
      resident: BlotterResident | BlotterResident[] | null;
    }
  >;

  return rows.map((row) => ({
    ...row,
    resident: Array.isArray(row.resident) ? row.resident[0] ?? null : row.resident ?? null,
  }));
}

/** Today's date and the current minute of day, both in Manila time. */
function manilaNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";

  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

async function getAuthenticatedOperator(): Promise<OperatorAuth> {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { ok: false, error: "Operator is not authenticated." };
  }

  const { data: operatorData, error: operatorError } = await supabase
    .from("tbl_operator")
    .select("id")
    .eq("user_id", user.id)
    .single();

  if (operatorError || !operatorData) {
    return { ok: false, error: "Failed to locate operator record." };
  }

  return { ok: true, supabase, operatorId: operatorData.id as number };
}

/** Pending, scheduled, rejected, completed, and expired blotters, newest first. */
export async function getBlottersAction(): Promise<BlotterRow[]> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("tbl_appointment_blotter")
    .select(BLOTTER_WITH_RESIDENT)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching blotters:", error.message);
    return [];
  }

  return normalizeRows(data);
}

/**
 * Operator assigns a time to a pending blotter, or moves the time of a scheduled one.
 * The date is fixed for pending and scheduled reports.
 */
export async function scheduleBlotterAction(input: {
  id: number;
  appointmentDate: string; // YYYY-MM-DD
  appointmentTime: string; // HH:MM
}): Promise<ActionResult> {
  const auth = await getAuthenticatedOperator();
  if (!auth.ok) return { success: false, error: auth.error };

  const { supabase, operatorId } = auth;

  if (!DATE_RE.test(input.appointmentDate)) {
    return { success: false, error: "Invalid appointment date." };
  }
  if (!(SLOT_TIMES as readonly string[]).includes(input.appointmentTime)) {
    return { success: false, error: "Invalid appointment time." };
  }

  // Load the current report so the date can be checked against what is stored.
  const { data: current, error: currentError } = await supabase
    .from("tbl_appointment_blotter")
    .select("appointment_date, blotter_status")
    .eq("id", input.id)
    .single();

  if (currentError || !current) {
    return { success: false, error: "Blotter not found." };
  }

  if (
    (current.blotter_status === "pending" || current.blotter_status === "scheduled") &&
    current.appointment_date !== input.appointmentDate
  ) {
    return { success: false, error: "The date is fixed. Only the time can be changed." };
  }

  const now = manilaNow();
  if (input.appointmentDate < now.date) {
    return { success: false, error: "That date has already passed." };
  }
  if (input.appointmentDate === now.date) {
    const [h, m] = input.appointmentTime.split(":").map(Number);
    if (h * 60 + m <= now.minutes) {
      return { success: false, error: "That time has already passed." };
    }
  }

  const { data: blocked, error: blockedError } = await supabase
    .from("blotter_dates_unavailable")
    .select("date")
    .eq("date", input.appointmentDate)
    .maybeSingle();

  if (blockedError) {
    console.error("Blocked date check failed:", blockedError.message);
    return { success: false, error: "Could not check availability." };
  }
  if (blocked) {
    return { success: false, error: "This date is blocked. Pick another day." };
  }

  const { data: taken, error: takenError } = await supabase
    .from("tbl_appointment_blotter")
    .select("id")
    .eq("appointment_date", input.appointmentDate)
    .eq("appointment_time", input.appointmentTime)
    .in("blotter_status", ["scheduled", "completed"])
    .neq("id", input.id)
    .maybeSingle();

  if (takenError) {
    console.error("Slot check failed:", takenError.message);
    return { success: false, error: "Could not check availability." };
  }
  if (taken) {
    return { success: false, error: "That time slot is already taken." };
  }

  const { data, error } = await supabase
    .from("tbl_appointment_blotter")
    .update({
      blotter_status: "scheduled",
      appointment_date: input.appointmentDate,
      appointment_time: input.appointmentTime,
      reviewed_by: operatorId,
    })
    .eq("id", input.id)
    .select(BLOTTER_COLUMNS)
    .single();

  if (error) {
    // Unique index catches two operators booking the same slot at once.
    if (error.code === "23505") {
      return { success: false, error: "That time slot was just taken. Pick another time." };
    }
    return { success: false, error: error.message };
  }

  return { success: true, data: data as BlotterRow };
}

export async function rejectBlotterAction(input: {
  id: number;
  rejectionReason: string;
}): Promise<ActionResult> {
  const auth = await getAuthenticatedOperator();
  if (!auth.ok) return { success: false, error: auth.error };

  const reason = input.rejectionReason.trim();
  if (!reason) return { success: false, error: "Rejection reason is required." };

  const { data, error } = await auth.supabase
    .from("tbl_appointment_blotter")
    .update({
      blotter_status: "rejected",
      rejection_reason: reason,
      reviewed_by: auth.operatorId,
    })
    .eq("id", input.id)
    .select(BLOTTER_COLUMNS)
    .single();

  if (error) return { success: false, error: error.message };

  return { success: true, data: data as BlotterRow };
}

export async function completeBlotterAction(id: number): Promise<ActionResult> {
  const auth = await getAuthenticatedOperator();
  if (!auth.ok) return { success: false, error: auth.error };

  const { data, error } = await auth.supabase
    .from("tbl_appointment_blotter")
    .update({
      blotter_status: "completed",
      reviewed_by: auth.operatorId,
    })
    .eq("id", id)
    .select(BLOTTER_COLUMNS)
    .single();

  if (error) return { success: false, error: error.message };

  return { success: true, data: data as BlotterRow };
}

const MAX_CALENDAR_DAYS = 62;

/** Scheduled or completed appointments whose date falls in [from, to). Dates are YYYY-MM-DD. */
export async function getBlotterCalendarAction({
  from,
  to,
}: {
  from: string;
  to: string;
}): Promise<ActionResult<BlotterRow[]>> {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    return { success: false, error: "Invalid date range." };
  }
  if (from >= to) {
    return { success: false, error: "Range start must be before range end." };
  }

  const days = (Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000);
  if (days > MAX_CALENDAR_DAYS) {
    return { success: false, error: "Date range is too large." };
  }

  const supabase = await createClient();

  const { data, error } = await supabase
    .from("tbl_appointment_blotter")
    .select(BLOTTER_WITH_RESIDENT)
    .in("blotter_status", ["scheduled", "completed"])
    .not("appointment_date", "is", null)
    .gte("appointment_date", from)
    .lt("appointment_date", to)
    .order("appointment_date", { ascending: true })
    .order("appointment_time", { ascending: true });

  if (error) {
    console.error("Error fetching blotter calendar:", error.message);
    return { success: false, error: "Could not load the calendar." };
  }

  return { success: true, data: normalizeRows(data) };
}

/** Deletes an expired blotter. Only operators can call this, and the date is re-checked on the server. */
export async function deleteBlotterAction(id: number): Promise<ActionResult<{ id: number }>> {
  const auth = await getAuthenticatedOperator();
  if (!auth.ok) return { success: false, error: auth.error };

  const { supabase } = auth;

  const { data: row, error: readError } = await supabase
    .from("tbl_appointment_blotter")
    .select("id, blotter_status, appointment_date")
    .eq("id", id)
    .single();

  if (readError || !row) return { success: false, error: "Blotter not found." };

  const today = manilaNow().date;
  const isExpired =
    row.blotter_status === "expired" ||
    ((row.blotter_status === "pending" || row.blotter_status === "scheduled") &&
      row.appointment_date !== null &&
      row.appointment_date < today);

  if (!isExpired) {
    return { success: false, error: "Only expired blotters can be deleted." };
  }

  const { error } = await supabase
    .from("tbl_appointment_blotter")
    .delete()
    .eq("id", id);

  if (error) return { success: false, error: error.message };

  revalidatePath("/");
  return { success: true, data: { id } };
}