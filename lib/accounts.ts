import { createAdminClient } from "@/utils/supabase/server";

export type Role = "operator" | "responder";

export const TABLES: Record<Role, string> = {
  operator: "tbl_operator",
  responder: "tbl_responder",
};

export function isRole(value: string): value is Role {
  return value === "operator" || value === "responder";
}

export type Account = {
  id: number;
  user_id: string;
  username: string | null;
  first_name: string | null;
  middle_name: string | null;
  surname: string | null;
  branch?: string | null;
  email: string | null;
};

// Emails live in Supabase Auth, not in the profile tables.
async function emailMap(): Promise<Map<string, string | null>> {
    const supabaseAdmin = createAdminClient();
  const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw new Error(error.message);
  return new Map(data.users.map((u) => [u.id, u.email ?? null]));
}

export async function listAccounts(role: Role): Promise<Account[]> {
    const supabaseAdmin = createAdminClient();

  const [{ data, error }, emails] = await Promise.all([
    supabaseAdmin.from(TABLES[role]).select("*").order("id"),
    emailMap(),
  ]);
  if (error) throw new Error(error.message);

  return (data as Omit<Account, "email">[]).map((row) => ({
    ...row,
    email: emails.get(row.user_id) ?? null,
  }));
}

export async function getAccount(role: Role, id: number): Promise<Account | null> {
    const supabaseAdmin = createAdminClient();

    const { data, error } = await supabaseAdmin
    .from(TABLES[role])
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(
    data.user_id
  );
  if (userError) throw new Error(userError.message);

  return {
    ...(data as Omit<Account, "email">),
    email: userData.user?.email ?? null,
  };
}