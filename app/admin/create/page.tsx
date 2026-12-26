"use client";

import { FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { createOperator, createResponder } from "@/app/actions/admin";

type Role = "operator" | "responder";
type Result = { success: true; message: string } | { success: false; error: string };

const ROLE_HELP: Record<Role, string> = {
  operator: "Dispatch staff who monitor and assign emergencies.",
  responder: "Field responders who claim incidents and share their location while on duty.",
};

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10";
const labelClass = "mb-1 block text-sm font-medium text-slate-700";
const sectionTitle = "text-xs font-semibold uppercase tracking-wider text-slate-500";

// Random password from letters and digits, using the browser's secure random source.
function generatePassword(length = 12) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

export default function CreateAccountPage() {
  const [role, setRole] = useState<Role>("operator");
  const [result, setResult] = useState<Result | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, startTransition] = useTransition();
  const isResponder = role === "responder";

  function changeRole(next: Role) {
    setRole(next);
    setResult(null);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);

    startTransition(async () => {
      const res = isResponder ? await createResponder(data) : await createOperator(data);
      setResult(res);
      if (res.success) {
        form.reset();
        setPassword("");
      }
    });
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Add account</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create a login, then share the email and password with the person directly.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-2">
          <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {(["operator", "responder"] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={role === r}
                onClick={() => changeRole(r)}
                className={`rounded-md px-3 py-2 text-sm font-medium capitalize transition ${
                  role === r ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <p className="px-2 pb-1 pt-2 text-xs text-slate-500">{ROLE_HELP[role]}</p>
        </div>

        {/* key forces a fresh form when the role changes */}
        <form key={role} onSubmit={submit} className="flex flex-col gap-7 p-6">
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className={`mb-3 ${sectionTitle}`}>Login</legend>
            <div className="sm:col-span-2">
              <label htmlFor="email" className={labelClass}>
                Email <span className="text-red-600">*</span>
              </label>
              <input id="email" name="email" type="email" required autoComplete="off" className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="password" className={labelClass}>
                Password <span className="text-red-600">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generatePassword());
                    setShowPassword(true);
                  }}
                  className="shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Generate
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>
            </div>
          </fieldset>

          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className={`mb-3 ${sectionTitle}`}>Profile</legend>
            <div>
              <label htmlFor="first_name" className={labelClass}>
                First name{isResponder && <span className="text-red-600"> *</span>}
              </label>
              <input id="first_name" name="first_name" required={isResponder} className={inputClass} />
            </div>
            <div>
              <label htmlFor="middle_name" className={labelClass}>
                Middle name
              </label>
              <input id="middle_name" name="middle_name" className={inputClass} />
            </div>
            <div>
              <label htmlFor="surname" className={labelClass}>
                Surname{isResponder && <span className="text-red-600"> *</span>}
              </label>
              <input id="surname" name="surname" required={isResponder} className={inputClass} />
            </div>
            {isResponder && (
              <div>
                <label htmlFor="branch" className={labelClass}>
                  Branch <span className="text-red-600">*</span>
                </label>
                <input id="branch" name="branch" required className={inputClass} />
              </div>
            )}
          </fieldset>

          {result && (
            <div
              role={result.success ? "status" : "alert"}
              className={`rounded-lg px-3 py-2 text-sm ${
                result.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}
            >
              <p>{result.success ? result.message : result.error}</p>
              {result.success && isResponder && (
                <p className="mt-1 text-xs text-emerald-800">
                  They sign in at <span className="font-mono">/pwa/responder/login</span>.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-5">
            <Link href="/admin" className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
              Cancel
            </Link>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {pending ? "Creating…" : `Create ${role}`}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}