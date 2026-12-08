import Link from "next/link";
import { notFound } from "next/navigation";
import { getAccount, isRole } from "@/lib/accounts";
import { AccountEditor } from "@/components/admin/AccountEditor";

export default async function AccountPage({
  params,
}: {
  params: Promise<{ role: string; id: string }>;
}) {
  const { role, id } = await params;
  const numericId = Number(id);

  if (!isRole(role) || !Number.isInteger(numericId)) notFound();

  const account = await getAccount(role, numericId);
  if (!account) notFound();

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-900">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link
          href={`/admin/accounts?role=${role}`}
          className="text-sm font-semibold text-blue-600 hover:text-blue-700"
        >
          ← Back to {role === "responder" ? "responders" : "operators"}
        </Link>
        <AccountEditor role={role} id={numericId} account={account} />
      </div>
    </main>
  );
}