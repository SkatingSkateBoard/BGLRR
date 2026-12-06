"use client";

import { FormEvent, useId, useState } from "react";
import { logout } from "@/app/actions/auth";
import { createOperator, createResponder } from "@/app/actions/admin";

type Result = { success: true; message: string } | { success: false; error: string };

type Field = {
  name: string;
  label: string;
  type?: "text" | "email" | "password";
  required?: boolean;
  placeholder?: string;
  hint?: string;
  minLength?: number;
  fullWidth?: boolean;
};

type Section = { title: string; fields: Field[] };

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[15px] text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const operatorSections: Section[] = [
  {
    title: "Login",
    fields: [
      { name: "email", label: "Email", type: "email", required: true, fullWidth: true },
      {
        name: "password",
        label: "Temporary password",
        type: "password",
        required: true,
        minLength: 8,
        fullWidth: true,
        hint: "At least 8 characters.",
      },
    ],
  },
  {
    title: "Profile",
    fields: [
      { name: "username", label: "Username", placeholder: "e.g. Operator-2", hint: "Optional." },
      { name: "first_name", label: "First name" },
      { name: "middle_name", label: "Middle name" },
      { name: "surname", label: "Surname", fullWidth: true },
    ],
  },
];

const responderSections: Section[] = [
  {
    title: "Login",
    fields: [
      { name: "email", label: "Email", type: "email", required: true, fullWidth: true },
      {
        name: "password",
        label: "Temporary password",
        type: "password",
        required: true,
        minLength: 8,
        fullWidth: true,
        hint: "At least 8 characters.",
      },
    ],
  },
  {
    title: "Profile",
    fields: [
      { name: "username", label: "Username", placeholder: "e.g. Responder-2", hint: "Optional." },
      { name: "branch", label: "Branch", required: true },
      { name: "first_name", label: "First name", required: true },
      { name: "middle_name", label: "Middle name" },
      { name: "surname", label: "Surname", required: true, fullWidth: true },
    ],
  },
];

function PasswordField({ id, name, required, minLength }: { id: string; name: string; required?: boolean; minLength?: number }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        required={required}
        minLength={minLength}
        autoComplete="new-password"
        className={`${inputClass} pr-16`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-xs font-semibold text-blue-600 hover:text-blue-700"
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function AccountForm({
  title,
  description,
  icon,
  accentClass,
  sections,
  action,
  buttonLabel,
}: {
  title: string;
  description: string;
  icon: string;
  accentClass: string;
  sections: Section[];
  action: (formData: FormData) => Promise<Result>;
  buttonLabel: string;
}) {
  const formId = useId();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setLoading(true);
    setResult(null);
    const res = await action(new FormData(form));
    setLoading(false);
    setResult(res);
    if (res.success) form.reset();
  }

  return (
    <section
      aria-labelledby={`${formId}-title`}
      className="flex flex-col gap-6 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm"
    >
      <div className="flex items-start gap-3.5">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${accentClass}`} aria-hidden="true">
          {icon}
        </div>
        <div>
          <h2 id={`${formId}-title`} className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        {sections.map((section) => (
          <div key={section.title}>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">{section.title}</h3>
            <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
              {section.fields.map((field) => {
                const id = `${formId}-${field.name}`;
                return (
                  <div key={field.name} className={field.fullWidth ? "sm:col-span-2" : undefined}>
                    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
                      {field.label}
                      {field.required && <span className="ml-0.5 text-red-600">*</span>}
                    </label>
                    {field.type === "password" ? (
                      <PasswordField id={id} name={field.name} required={field.required} minLength={field.minLength} />
                    ) : (
                      <input
                        id={id}
                        name={field.name}
                        type={field.type ?? "text"}
                        required={field.required}
                        minLength={field.minLength}
                        placeholder={field.placeholder}
                        className={inputClass}
                      />
                    )}
                    {field.hint && <p className="mt-1.5 text-xs text-slate-500">{field.hint}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-blue-600 px-4 py-3 text-[15px] font-semibold text-white transition hover:bg-blue-700 disabled:cursor-wait disabled:opacity-75"
        >
          {loading ? "Creating…" : buttonLabel}
        </button>
      </form>

      {result && (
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
      )}
    </section>
  );
}

export default function CreateAccountsPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
      <div className="mx-auto flex max-w-5xl flex-col gap-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Create accounts</h1>
            <p className="mt-1 text-[15px] text-slate-500">
              Add new operators and responders. Share the temporary password securely.
            </p>
          </div>
          <button
            onClick={() => logout("admin")}
            className="rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50"
          >
            Log out
          </button>
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <AccountForm
            title="Operator"
            description="Creates a login with the operator role."
            icon="OP"
            accentClass="bg-blue-50 text-blue-700"
            sections={operatorSections}
            action={createOperator}
            buttonLabel="Create operator"
          />
          <AccountForm
            title="Responder"
            description="Creates a login with the responder role and a responder profile."
            icon="RS"
            accentClass="bg-emerald-50 text-emerald-700"
            sections={responderSections}
            action={createResponder}
            buttonLabel="Create responder"
          />
        </div>
      </div>
    </main>
  );
}