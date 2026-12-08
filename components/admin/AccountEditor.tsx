"use client";

import { FormEvent, InputHTMLAttributes, useState, useTransition } from "react";
import { updateAccount, resetPassword } from "@/app/actions/accounts";
import type { Account, Role } from "@/lib/accounts";

type Result = { success: true; message: string } | { success: false; error: string };

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[15px] text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const cardClass = "flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm";
const buttonClass =
  "justify-self-start rounded-lg bg-blue-600 px-5 py-2.5 text-[15px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-75";

function Field({
  label,
  full,
  ...input
}: { label: string; full?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={full ? "sm:col-span-2" : undefined}>
      <label htmlFor={input.name} className="mb-1.5 block text-sm font-semibold">
        {label}
        {input.required && <span className="ml-0.5 text-red-600">*</span>}
      </label>
      <input id={input.name} {...input} className={inputClass} />
    </div>
  );
}

function Banner({ result }: { result: Result }) {
  return (
    <p
      role={result.success ? "status" : "alert"}
      className={`rounded-lg border px-4 py-3 text-sm leading-relaxed ${
        result.success
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {result.success ? result.message : result.error}
    </p>
  );
}

export function AccountEditor({ role, id, account }: { role: Role; id: number; account: Account }) {
  const [detailsResult, setDetailsResult] = useState<Result | null>(null);
  const [pwResult, setPwResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  const fullName =
    [account.first_name, account.middle_name, account.surname].filter(Boolean).join(" ") ||
    account.username ||
    "Unnamed account";

  function saveDetails(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(async () => {
      setDetailsResult(await updateAccount(role, id, data));
    });
  }

  function resetPw(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);

    if (data.get("password") !== data.get("confirm")) {
      setPwResult({ success: false, error: "Passwords do not match." });
      return;
    }

    startTransition(async () => {
      const res = await resetPassword(role, id, data);
      setPwResult(res);
      if (res.success) form.reset();
    });
  }

  return (
    <>
      <section className={cardClass}>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{fullName}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {role === "responder" ? "Responder" : "Operator"} · Username {account.username ?? "—"}
          </p>
        </div>

        <form onSubmit={saveDetails} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <Field label="Email" name="email" type="email" defaultValue={account.email ?? ""} required full />
            <Field
              label="First name"
              name="first_name"
              defaultValue={account.first_name ?? ""}
              required={role === "responder"}
            />
            <Field label="Middle name" name="middle_name" defaultValue={account.middle_name ?? ""} />
            <Field
              label="Surname"
              name="surname"
              defaultValue={account.surname ?? ""}
              required={role === "responder"}
              full={role !== "responder"}
            />
            {role === "responder" && (
              <Field label="Branch" name="branch" defaultValue={account.branch ?? ""} required full />
            )}
          </div>
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Saving…" : "Save changes"}
          </button>
        </form>

        {detailsResult && <Banner result={detailsResult} />}
      </section>

      <section className={cardClass}>
        <div>
          <h2 className="text-lg font-semibold">Reset password</h2>
          <p className="mt-1 text-sm text-slate-500">
            Sets a new password for this account. Share it with the account holder securely.
          </p>
        </div>

        <form onSubmit={resetPw} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <Field
              label="New password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              full
            />
            <Field
              label="Confirm password"
              name="confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              full
            />
          </div>
          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? "Resetting…" : "Reset password"}
          </button>
        </form>

        {pwResult && <Banner result={pwResult} />}
      </section>
    </>
  );
}