"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { getCurrentOperatorId } from "@/app/actions/helpers"; // adjust to your operator auth helper

const TABLE = "blotter_dates_unavailable";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type BlockedDateResult =
  | { success: true; data: string[] }
  | { success: false; error: string };

export type ToggleBlockedDateResult =
  | { success: true; date: string; blocked: boolean }
  | { success: false; error: string };

// Today's date in Manila, as YYYY-MM-DD.
function manilaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

/** Blocked dates in [from, to), both YYYY-MM-DD. */
export async function getBlockedDatesAction(input: {
  from: string;
  to: string;
}): Promise<BlockedDateResult> {
  if (!DATE_RE.test(input.from) || !DATE_RE.test(input.to)) {
    return { success: false, error: "Invalid date range." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from(TABLE)
    .select("date")
    .gte("date", input.from)
    .lt("date", input.to)
    .order("date", { ascending: true });

  if (error) {
    console.error("Load blocked dates failed:", error);
    return { success: false, error: "Could not load blocked dates." };
  }

  return { success: true, data: (data ?? []).map((row) => row.date as string) };
}

/** Operator only. Blocks the date when blocked is true, unblocks it when false. */
export async function setBlockedDateAction(input: {
  date: string;
  blocked: boolean;
}): Promise<ToggleBlockedDateResult> {
  const operatorId = await getCurrentOperatorId();
  if (!operatorId) {
    return { success: false, error: "Please log in again." };
  }

  if (!DATE_RE.test(input.date)) {
    return { success: false, error: "Invalid date." };
  }
  if (input.date < manilaToday()) {
    return { success: false, error: "Past dates can't be blocked or unblocked." };
  }

  const supabase = await createClient();

  if (input.blocked) {
    const { error } = await supabase
      .from(TABLE)
      .upsert({ date: input.date }, { onConflict: "date", ignoreDuplicates: true });

    if (error) {
      console.error("Block date failed:", error);
      return { success: false, error: "Could not block this date." };
    }
  } else {
    const { error } = await supabase.from(TABLE).delete().eq("date", input.date);

    if (error) {
      console.error("Unblock date failed:", error);
      return { success: false, error: "Could not unblock this date." };
    }
  }

  revalidatePath("/pwa/resident/blotter");
  revalidatePath("/pwa/responder/blotter"); // adjust to your operator route
  return { success: true, date: input.date, blocked: input.blocked };
}