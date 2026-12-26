"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/utils/supabase/server";
import { isRole, TABLES, type Role } from "@/lib/accounts";

type Result = { success: true; message: string } | { success: false; error: string };

async function assertAdmin(): Promise<Result | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.app_metadata?.role !== "admin") {
    return { success: false, error: "You are not allowed to do this." };
  }
  return null;
}

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function userIdFor(role: Role, id: number): Promise<string | null> {
  const supabaseAdmin = createAdminClient();
  const { data } = await supabaseAdmin
    .from(TABLES[role])
    .select("user_id")
    .eq("id", id)
    .maybeSingle();
  return data?.user_id ?? null;
}

export async function updateAccount(role: string, id: number, formData: FormData): Promise<Result> {
    const denied = await assertAdmin();
  if (denied) return denied;

  await assertAdmin();
  if (!isRole(role)) return { success: false, error: "Unknown account type." };

  const email = field(formData, "email").toLowerCase();
  const firstName = field(formData, "first_name") || null;
  const middleName = field(formData, "middle_name") || null;
  const surname = field(formData, "surname") || null;
  const branch = field(formData, "branch") || null;

  if (!email) return { success: false, error: "Email is required." };
  if (role === "responder" && (!firstName || !surname || !branch)) {
    return { success: false, error: "First name, surname, and branch are required for responders." };
  }

  const userId = await userIdFor(role, id);
  if (!userId) return { success: false, error: "Account not found." };

  const supabaseAdmin = createAdminClient();

  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    email,
    email_confirm: true,
  });
  if (authError) return { success: false, error: authError.message };

  const updates: Record<string, string | null> = {
    first_name: firstName,
    middle_name: middleName,
    surname,
  };
  if (role === "responder") updates.branch = branch;

  const { error } = await supabaseAdmin.from(TABLES[role]).update(updates).eq("id", id);
  if (error) {
    console.error("[updateAccount]", error.message);
    return { success: false, error: "Could not save the profile changes." };
  }

  revalidatePath("/admin/accounts");
  revalidatePath(`/admin/accounts/${role}/${id}`);
  return { success: true, message: "Changes saved." };
}

export async function resetPassword(role: string, id: number, formData: FormData): Promise<Result> {
    const denied = await assertAdmin();
  if (denied) return denied;
  await assertAdmin();
  if (!isRole(role)) return { success: false, error: "Unknown account type." };

  const password = String(formData.get("password") ?? "");
  if (password.length < 8) {
    return { success: false, error: "Password must be at least 8 characters." };
  }

  const userId = await userIdFor(role, id);
  if (!userId) return { success: false, error: "Account not found." };

  const supabaseAdmin = createAdminClient();
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password });
  if (error) return { success: false, error: error.message };

  return { success: true, message: "Password reset. Share the new password securely." };
}