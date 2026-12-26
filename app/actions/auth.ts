"use server";

import { redirect } from "next/navigation";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { headers } from "next/headers";
type Role = 'operator' | 'resident' | 'responder' | 'admin'

export async function logout(role?: Role, fcmToken?: string) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Remove only this phone's token. Browser logouts pass no token, so nothing is deleted.
  if (user && fcmToken) {
    const admin = createAdminClient();
    await admin
      .from("tbl_fcm_tokens")
      .delete()
      .eq("token", fcmToken)
      .eq("user_id", user.id);
  }

  await supabase.auth.signOut();

  if (role === "responder") {
    redirect("/pwa/responder/login");
  } else if (role === "resident") {
    redirect("/pwa/resident/login");
  } else {
    redirect("/");
  }
}
//resident
export async function login(email: string, password: string) {
  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })

  if (error) {
    const isEmailNotConfirmed = 
      error.code === "email_not_confirmed" || 
      error.message.toLowerCase().includes("email not confirmed")

    return {
      success: false,
      error: error.message,
      isEmailNotConfirmed,
    }
  }

  return { success: true }
}

async function findEmailByUsername(username: string): Promise<string | null> {
  const admin = createAdminClient();

  for (const table of ["tbl_operator", "tbl_responder"]) {
    const { data, error } = await admin
      .from(table)
      .select("user_id")
      .ilike("username", username.replace(/[\\%_]/g, "\\$&"))
      .maybeSingle();

    if (error) {
      console.error("[findEmailByUsername]", table, error.message);
      continue;
    }

    if (data?.user_id) {
      const { data: userData, error: userError } = await admin.auth.admin.getUserById(
        data.user_id
      );
      if (userError) {
        console.error("[findEmailByUsername auth]", userError.message);
        return null;
      }
      return userData.user?.email ?? null;
    }
  }

  return null;
}

// Operators and responders can sign in with either their email or their username.
// Operators and responders can sign in with either their email or their username.
export async function operatorOrResponderLogin(identifier: string, password: string) {
  const value = identifier.trim();
  const invalid = {
    success: false as const,
    error: "Invalid email/username or password.",
    isEmailNotConfirmed: false,
  };

  if (!value || !password) return invalid;

  const email = value.includes("@")
    ? value.toLowerCase()
    : await findEmailByUsername(value);

  if (!email) return invalid;

  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    const isEmailNotConfirmed =
      error.code === "email_not_confirmed" ||
      error.message.toLowerCase().includes("email not confirmed");

    return {
      success: false as const,
      error: isEmailNotConfirmed ? error.message : invalid.error,
      isEmailNotConfirmed,
    };
  }

  return { success: true as const };
}

export async function 

isResidentVerified() {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  
  if (userError || !user) {
    return { success: false, error: "User is not authenticated." };
  }

  const {data: resident, error: residentError } = await supabase
    .from("tbl_resident")
    .select("status")
    .eq("user_id", user.id)
    .single();
    
  if (residentError || !resident) {
    return { success: false, error: "Resident record not found." };
  }

  return { success: true, status: resident.status};
}

export async function forgotPassword(email: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: "Please enter your email address." };
  }

  const h = await headers();
  const origin = h.get("origin") ?? `https://${h.get("host")}`;

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: `${origin}/pwa/resident/reset-password`,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}