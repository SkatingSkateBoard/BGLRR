"use server";

import { createClient } from "@/utils/supabase/server";

export type EmergencyStatus = "Pending" | "Dispatched" | "Resolved";

export interface EmergencyHistoryItem {
  id: string;
  category: string;
  detail: string;
  status: "Resolved";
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

  const { data, error } = await supabase
    .from("tbl_emergency") // TODO: Replace with your actual emergency table name
    .select("id, category, detail, status, resolved_at, created_at")
    .eq("resident_id", residentId)
    .ilike("status", "resolved") // Ensures only resolved records are returned
    .order("resolved_at", { ascending: false, nullsFirst: false });

  if (error) {
    console.error("Error fetching resident emergency history:", error.message);
    return [];
  }

  return (data ?? []).map((row) => ({
    id: String(row.id),
    category: row.category ?? "Emergency Report",
    detail: row.detail ?? "No additional details provided.",
    status: "Resolved",
    date: formatManilaDate(row.resolved_at ?? row.created_at),
  }));
}
