import Link from "next/link";
import { isRole, listAccounts, type Role } from "@/lib/accounts";

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const { role: roleParam } = await searchParams;
  const role: Role = roleParam && isRole(roleParam) ? roleParam : "responder";
  const accounts = await listAccounts(role);

  const tabClass = (active: boolean) =>
    `rounded-lg border px-4 py-2 text-sm font-semibold transition ${
      active
        ? "border-blue-600 bg-blue-600 text-white"
        : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50"
    }`;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Accounts</h1>
            <p className="mt-1 text-[15px] text-slate-500">View and update operators and responders.</p>
          </div>
          <Link href="/admin/create" className="text-sm font-semibold text-blue-600 hover:text-blue-700">
            + Create account
          </Link>
        </header>

        <nav className="flex gap-2">
          <Link href="/admin/accounts?role=responder" className={tabClass(role === "responder")}>
            Responders
          </Link>
          <Link href="/admin/accounts?role=operator" className={tabClass(role === "operator")}>
            Operators
          </Link>
        </nav>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-100 text-left text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Username</th>
                {role === "responder" && <th className="px-4 py-3">Branch</th>}
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No {role === "responder" ? "responders" : "operators"} yet.
                  </td>
                </tr>
              )}
              {accounts.map((a) => {
                const name = [a.first_name, a.middle_name, a.surname].filter(Boolean).join(" ") || "—";
                return (
                  <tr key={a.id} className="border-t border-slate-200 hover:bg-slate-50">
                    <td className="px-4 py-3.5 font-medium">{name}</td>
                    <td className="px-4 py-3.5 text-slate-600">{a.username ?? "—"}</td>
                    {role === "responder" && <td className="px-4 py-3.5 text-slate-600">{a.branch ?? "—"}</td>}
                    <td className="px-4 py-3.5 text-slate-600">{a.email ?? "—"}</td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/admin/accounts/${role}/${a.id}`}
                        className="font-semibold text-blue-600 hover:text-blue-700"
                      >
                        Manage →
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}