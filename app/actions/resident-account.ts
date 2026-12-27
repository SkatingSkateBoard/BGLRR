"use server";

import { createClient, createAdminClient } from "@/utils/supabase/server";

export type ResidentProfile = {
  firstName: string;
  middleName: string;
  lastName: string;
  suffix: string;
  age: number | null;
  phone: string;
  currentAddress: string;
  email: string;
};

type Fail = { ok: false; error: string };

// Finds the logged-in resident. The user comes from the session, so a resident can only read their own row.
async function loadMe() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return null;

  const admin = createAdminClient();
  const { data: resident } = await admin
    .from("tbl_resident")
    .select("id, first_name, middle_name, last_name, suffix, age, phone_number")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!resident) return null;

  return { user, admin, resident };
}

export async function getResidentProfileAction(): Promise<{ ok: true; profile: ResidentProfile } | Fail> {
  const me = await loadMe();
  if (!me) return { ok: false, error: "Hindi ka naka-login o walang resident record." };

  const { data: address } = await me.admin
    .from("address_info")
    .select("current_address")
    .eq("resident_id", me.resident.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    ok: true,
    profile: {
      firstName: me.resident.first_name ?? "",
      middleName: me.resident.middle_name ?? "",
      lastName: me.resident.last_name ?? "",
      suffix: me.resident.suffix ?? "",
      age: me.resident.age ?? null,
      phone: me.resident.phone_number ?? "",
      currentAddress: address?.current_address ?? "",
      email: me.user.email ?? "",
    },
  };
}

export async function changeResidentPasswordAction(current: string, next: string): Promise<{ ok: true } | Fail> {
  if (next.length < 8) return { ok: false, error: "Hindi bababa sa 8 characters ang bagong password." };
  if (next === current) return { ok: false, error: "Dapat iba ang bagong password sa kasalukuyan." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Hindi ka naka-login." };

  // Confirms the current password before allowing the change.
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: current,
  });
  if (signInError) return { ok: false, error: "Mali ang kasalukuyang password." };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { ok: false, error: "Hindi napalitan ang password. Subukan ulit." };

  return { ok: true };
}