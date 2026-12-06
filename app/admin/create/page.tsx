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

type Section = {
  title: string;
  fields: Field[];
};

const colors = {
  primary: "#2563eb",
  primaryHover: "#1d4ed8",
  danger: "#dc2626",
  text: "#0f172a",
  muted: "#64748b",
  border: "#e2e8f0",
  surface: "#ffffff",
  page: "#f8fafc",
  successBg: "#ecfdf5",
  successText: "#047857",
  errorBg: "#fef2f2",
  errorText: "#b91c1c",
};

const styles = {
  page: {
    minHeight: "100vh",
    background: colors.page,
    padding: "48px 16px",
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    color: colors.text,
  } satisfies React.CSSProperties,

  container: {
    maxWidth: "1040px",
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: "28px",
  } satisfies React.CSSProperties,

  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "16px",
  } satisfies React.CSSProperties,

  headerTitle: {
    margin: 0,
    fontSize: "28px",
    fontWeight: 700,
    letterSpacing: "-0.02em",
  } satisfies React.CSSProperties,

  headerSubtitle: {
    margin: "4px 0 0",
    color: colors.muted,
    fontSize: "15px",
  } satisfies React.CSSProperties,

  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(440px, 1fr))",
    gap: "24px",
    alignItems: "start",
  } satisfies React.CSSProperties,

  card: {
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: "14px",
    padding: "28px",
    boxShadow: "0 1px 2px rgba(15,23,42,0.04), 0 8px 24px rgba(15,23,42,0.04)",
    display: "flex",
    flexDirection: "column",
    gap: "22px",
  } satisfies React.CSSProperties,

  cardHeader: {
    display: "flex",
    gap: "14px",
    alignItems: "flex-start",
  } satisfies React.CSSProperties,

  badge: (bg: string, fg: string): React.CSSProperties => ({
    flexShrink: 0,
    width: "40px",
    height: "40px",
    borderRadius: "10px",
    background: bg,
    color: fg,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "16px",
  }),

  cardTitle: {
    margin: 0,
    fontSize: "18px",
    fontWeight: 650,
  } satisfies React.CSSProperties,

  cardDescription: {
    margin: "4px 0 0",
    color: colors.muted,
    fontSize: "14px",
    lineHeight: 1.5,
  } satisfies React.CSSProperties,

  sectionTitle: {
    margin: "0 0 12px",
    fontSize: "12px",
    fontWeight: 700,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: colors.muted,
  } satisfies React.CSSProperties,

  fieldGrid: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "14px 16px",
  } satisfies React.CSSProperties,

  label: {
    display: "block",
    marginBottom: "6px",
    fontSize: "14px",
    fontWeight: 600,
  } satisfies React.CSSProperties,

  required: {
    color: colors.danger,
    marginLeft: "2px",
  } satisfies React.CSSProperties,

  input: {
    width: "100%",
    padding: "10px 12px",
    border: `1px solid ${colors.border}`,
    borderRadius: "8px",
    fontSize: "15px",
    background: "#fff",
    color: colors.text,
    boxSizing: "border-box",
    outline: "none",
  } satisfies React.CSSProperties,

  hint: {
    margin: "6px 0 0",
    fontSize: "12px",
    color: colors.muted,
  } satisfies React.CSSProperties,

  toggle: {
    position: "absolute",
    right: "8px",
    top: "50%",
    transform: "translateY(-50%)",
    background: "transparent",
    border: "none",
    color: colors.primary,
    fontSize: "13px",
    fontWeight: 600,
    cursor: "pointer",
    padding: "4px 8px",
  } satisfies React.CSSProperties,

  submit: (loading: boolean): React.CSSProperties => ({
    padding: "12px",
    background: loading ? colors.primaryHover : colors.primary,
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    cursor: loading ? "wait" : "pointer",
    fontSize: "15px",
    fontWeight: 600,
    opacity: loading ? 0.75 : 1,
    transition: "background 0.15s",
  }),

  banner: (ok: boolean): React.CSSProperties => ({
    margin: 0,
    padding: "12px 14px",
    borderRadius: "8px",
    fontSize: "14px",
    lineHeight: 1.5,
    background: ok ? colors.successBg : colors.errorBg,
    color: ok ? colors.successText : colors.errorText,
    border: `1px solid ${ok ? "#a7f3d0" : "#fecaca"}`,
  }),

  logout: {
    padding: "10px 18px",
    background: "#fff",
    color: colors.danger,
    border: `1px solid #fecaca`,
    borderRadius: "8px",
    cursor: "pointer",
    fontSize: "14px",
    fontWeight: 600,
  } satisfies React.CSSProperties,
};

function PasswordField({
  id,
  name,
  required,
  minLength,
}: {
  id: string;
  name: string;
  required?: boolean;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div style={{ position: "relative" }}>
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        required={required}
        minLength={minLength}
        autoComplete="new-password"
        style={{ ...styles.input, paddingRight: "64px" }}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        style={styles.toggle}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function FieldInput({ field, id }: { field: Field; id: string }) {
  if (field.type === "password") {
    return (
      <PasswordField
        id={id}
        name={field.name}
        required={field.required}
        minLength={field.minLength}
      />
    );
  }

  return (
    <input
      id={id}
      name={field.name}
      type={field.type ?? "text"}
      required={field.required}
      minLength={field.minLength}
      placeholder={field.placeholder}
      autoComplete={field.type === "email" ? "off" : undefined}
      style={styles.input}
    />
  );
}

function AccountForm({
  title,
  description,
  icon,
  accent,
  sections,
  action,
  buttonLabel,
}: {
  title: string;
  description: string;
  icon: string;
  accent: { bg: string; fg: string };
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
    <section style={styles.card} aria-labelledby={`${formId}-title`}>
      <div style={styles.cardHeader}>
        <div style={styles.badge(accent.bg, accent.fg)} aria-hidden="true">
          {icon}
        </div>
        <div>
          <h2 id={`${formId}-title`} style={styles.cardTitle}>
            {title}
          </h2>
          <p style={styles.cardDescription}>{description}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
        {sections.map((section) => (
          <div key={section.title}>
            <h3 style={styles.sectionTitle}>{section.title}</h3>
            <div style={styles.fieldGrid}>
              {section.fields.map((field) => {
                const id = `${formId}-${field.name}`;
                return (
                  <div
                    key={field.name}
                    style={{ gridColumn: field.fullWidth ? "1 / -1" : undefined }}
                  >
                    <label htmlFor={id} style={styles.label}>
                      {field.label}
                      {field.required && <span style={styles.required}>*</span>}
                    </label>
                    <FieldInput field={field} id={id} />
                    {field.hint && <p style={styles.hint}>{field.hint}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <button type="submit" disabled={loading} style={styles.submit(loading)}>
          {loading ? "Creating…" : buttonLabel}
        </button>
      </form>

      {result && (
        <p role={result.success ? "status" : "alert"} style={styles.banner(result.success)}>
          {result.success ? result.message : result.error}
        </p>
      )}
    </section>
  );
}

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

export default function CreateAccountsPage() {
  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <div>
            <h1 style={styles.headerTitle}>Create accounts</h1>
            <p style={styles.headerSubtitle}>
              Add new operators and responders. Share the temporary password securely.
            </p>
          </div>
          <button onClick={() => logout("admin")} style={styles.logout}>
            Log out
          </button>
        </header>

        <div style={styles.grid}>
          <AccountForm
            title="Operator"
            description="Creates a login with the operator role."
            icon="OP"
            accent={{ bg: "#eff6ff", fg: "#1d4ed8" }}
            sections={operatorSections}
            action={createOperator}
            buttonLabel="Create operator"
          />

          <AccountForm
            title="Responder"
            description="Creates a login with the responder role and a responder profile."
            icon="RS"
            accent={{ bg: "#ecfdf5", fg: "#047857" }}
            sections={responderSections}
            action={createResponder}
            buttonLabel="Create responder"
          />
        </div>
      </div>
    </main>
  );
}