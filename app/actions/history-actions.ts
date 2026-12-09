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
  const auth = await getAuthenticatedResident();
  if (!auth.ok) {
    console.error("Emergency history auth error:", auth.error);
    return [];
  }

  const { supabase, residentId } = auth;

  // Query the parent request table to get both Resolved and Cancelled emergencies
  const { data, error } = await supabase
    .from("tbl_emergency_request") // <-- Verify exact parent table name
    .select(`
      id,
      category,
      status,
      cancel_reason,
      created_at,
      updated_at,
      tbl_emergency_result (
        resolved_at,
        summary,
        operator_notes,
        responder_notes
      )
    `)
    .eq("resident_id", residentId)
    .in("status", ["Resolved", "Cancelled", "resolved", "cancelled"])
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching resident emergency history:", error.message);
    return [];
  }

  return (data ?? []).map((row: any) => {
    const isCancelled = row.status?.toLowerCase() === "cancelled";
    // Handle whether Supabase returns the joined relation as an object or single-item array
    const result = Array.isArray(row.tbl_emergency_result)
      ? row.tbl_emergency_result[0]
      : row.tbl_emergency_result;

    return {
      id: `EMG-${row.id}`,
      category: row.category ?? "Emergency Report",
      status: isCancelled ? "Cancelled" : "Resolved",
      // Show cancellation reason if cancelled; otherwise show result summary/notes
      detail: isCancelled
        ? row.cancel_reason ?? "Cancelled with no reason provided."
        : result?.summary ?? result?.responder_notes ?? result?.operator_notes ?? "Emergency resolved.",
      date: formatManilaDate(result?.resolved_at ?? row.updated_at ?? row.created_at),
    };
  });
}