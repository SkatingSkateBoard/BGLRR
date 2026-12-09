"use server";

import { createClient } from "@/utils/supabase/server";

export type EmergencyStatus = "Pending" | "Dispatched" | "Resolved";

export interface EmergencyHistoryItem {
  id: string;
  category: string;
  detail: string;
  status: "Resolved" | "Cancelled";
  date: string;
}

type ResidentAuth =
  | { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; residentId: string }
  | { ok: false; error: string };

/** Formats a timestamp into a readable Manila date/time string for the UI. */
function formatManilaDate(isoString: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(isoString));
}

/** Verifies the logged-in user and resolves their `tbl_resident` primary key. */
async function getAuthenticatedResident(): Promise<ResidentAuth> {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return { ok: false, error: "Resident is not authenticated." };
  }

  const { data: residentData, error: residentError } = await supabase
    .from("tbl_resident")
    .select("id")
    .eq("user_id", user.id)
    .single();

  if (residentError || !residentData) {
    return { ok: false, error: "Failed to locate resident record." };
  }

  return { ok: true, supabase, residentId: String(residentData.id) };
}

/**
 * Fetches only RESOLVED emergency reports belonging to the current resident,
 * ordered newest first.
 */
export async function getResidentEmergencyHistoryAction(): Promise<EmergencyHistoryItem[]> {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: resident } = await supabase
    .from("tbl_resident")
    .select("id")
    .eq("user_id", user.id)
    .single();
  if (!resident) return [];

  const { data, error } = await supabase
    .from("tbl_emergency_req")
    .select(`
      id,
      category,
      status,
      created_at,
      resident_description,
      tbl_emergency_result (
        resolved_at,
        cancelled_at,
        summary,
        operator_notes,
        responder_notes
      )
    `)
    .eq("resident_id", resident.id)
    .in("status", ["resolved", "cancelled"])
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching resident emergency history:", error.message);
    return [];
  }

  return (data ?? []).map((row) => {
    const result = Array.isArray(row.tbl_emergency_result)
      ? row.tbl_emergency_result[0]
      : row.tbl_emergency_result;
    const isCancelled = row.status === "cancelled";

    return {
      id: String(row.id),
      category: row.category,
      status: isCancelled ? "Cancelled" : "Resolved",
      detail: isCancelled
        ? result?.operator_notes ?? result?.summary ?? "No reason given."
        : result?.summary ?? "No summary available.",
      date: formatManilaDate(
        (isCancelled ? result?.cancelled_at : result?.resolved_at) ?? row.created_at
      ),
    };
  });
}