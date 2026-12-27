"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  changeResidentPasswordAction,
  getResidentProfileAction,
  type ResidentProfile,
} from "@/app/actions/resident-account";

type Message = { tone: "ok" | "error"; text: string } | null;

const CARD = "overflow-hidden rounded-2xl border border-zinc-200 shadow-sm";
const LABEL = "block text-xs font-bold text-zinc-600";
const INPUT = "mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 focus:border-zinc-800 focus:outline-none";
const BUTTON = "w-full rounded-xl bg-[#111] py-3 font-bold text-white disabled:opacity-50";

function Notice({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p
      role={message.tone === "error" ? "alert" : "status"}
      className={`rounded-xl p-3 text-sm ${
        message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"
      }`}
    >
      {message.text}
    </p>
  );
}

/** Top of the account page: real name and email. */
export function AccountHeader() {
  const [profile, setProfile] = useState<ResidentProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    getResidentProfileAction().then((res) => {
      if (!cancelled && res.ok) setProfile(res.profile);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const name = profile ? [profile.firstName, profile.lastName].filter(Boolean).join(" ") : "";
  const initials = profile ? `${profile.firstName.charAt(0)}${profile.lastName.charAt(0)}`.toUpperCase() : "";

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 p-4 shadow-sm">
      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#2020a2] text-lg font-bold text-white">
        {initials || "·"}
      </div>
      <div className="min-w-0">
        <p className="truncate font-bold text-zinc-900">{name || "Resident"}</p>
        <p className="truncate text-sm text-zinc-500">{profile?.email || "Resident account"}</p>
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b border-zinc-100 py-2.5 last:border-b-0">
      <span className="text-sm text-zinc-500">{label}</span>
      <span className="text-right text-sm font-semibold text-zinc-900">{value || "—"}</span>
    </div>
  );
}

/** "Profile information": read-only view of the resident's details. */
export function ProfileSection() {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<ResidentProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Loads the details the first time the section opens.
  useEffect(() => {
    if (!open || profile) return;
    let cancelled = false;
    getResidentProfileAction().then((res) => {
      if (cancelled) return;
      if (res.ok) setProfile(res.profile);
      else setError(res.error);
    });
    return () => {
      cancelled = true;
    };
  }, [open, profile]);

  return (
    <div className={CARD}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-zinc-900">Profile information</span>
          <span className="mt-0.5 block text-xs text-zinc-500">Name, phone, and address</span>
        </span>
        <span className="text-zinc-400">{open ? "⌃" : "›"}</span>
      </button>

      {open && (
        <div className="border-t border-zinc-200 px-4 py-2">
          {error && <Notice message={{ tone: "error", text: error }} />}
          {!profile && !error && <p className="py-3 text-sm text-zinc-500">Kinukuha ang detalye...</p>}
          {profile && (
            <>
              <DetailRow label="Pangalan" value={[profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(" ")} />
              <DetailRow label="Suffix" value={profile.suffix} />
              <DetailRow label="Edad" value={profile.age === null ? "" : String(profile.age)} />
              <DetailRow label="Phone" value={profile.phone} />
              <DetailRow label="Current address" value={profile.currentAddress} />
              <DetailRow label="Email" value={profile.email} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** "Change password": asks for the current password, then the new one twice. */
export function PasswordSection() {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (next !== confirm) {
      setMessage({ tone: "error", text: "Hindi magkapareho ang bagong password." });
      return;
    }
    setSaving(true);
    const res = await changeResidentPasswordAction(current, next);
    setSaving(false);
    if (res.ok) {
      setCurrent("");
      setNext("");
      setConfirm("");
      setMessage({ tone: "ok", text: "Napalitan na ang password mo." });
    } else {
      setMessage({ tone: "error", text: res.error });
    }
  };

  return (
    <div className={CARD}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-zinc-900">Change password</span>
          <span className="mt-0.5 block text-xs text-zinc-500">Privacy & security</span>
        </span>
        <span className="text-zinc-400">{open ? "⌃" : "›"}</span>
      </button>

      {open && (
        <form onSubmit={submit} className="space-y-3 border-t border-zinc-200 px-4 py-4">
          <label className={LABEL}>
            Kasalukuyang password
            <input
              type="password"
              autoComplete="current-password"
              className={INPUT}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              required
            />
          </label>
          <label className={LABEL}>
            Bagong password
            <input
              type="password"
              autoComplete="new-password"
              className={INPUT}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              minLength={8}
              required
            />
          </label>
          <label className={LABEL}>
            Ulitin ang bagong password
            <input
              type="password"
              autoComplete="new-password"
              className={INPUT}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={8}
              required
            />
          </label>

          <Notice message={message} />

          <button type="submit" disabled={saving || !current || !next || !confirm} className={BUTTON}>
            {saving ? "Pinapalitan..." : "Palitan ang password"}
          </button>
        </form>
      )}
    </div>
  );
}