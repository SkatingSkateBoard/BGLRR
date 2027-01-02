"use client";

import { useAppDialog } from "@/components/shared/app-dialog";
import { use, useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { useSearchParams, useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useParticipants,
  useLocalParticipant,
  useRoomContext,
  useConnectionState,
} from "@livekit/components-react";
import { ConnectionState, Track } from "livekit-client";
import {
  createCallRecord,
  notifyResponder,
  processCallRecording,
  discardFalseAlarm,
} from "@/app/actions/livekit";
import { getOperatorCallSummary, type OperatorCallSummary } from "@/app/actions/operator-call-actions";
import { useCallRecorder } from "@/app/hooks/useCallRecorder";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { createClient } from "@/utils/supabase/client";
import { useOperatorLocations } from "@/app/hooks/useOperatorLocation";
import { useBackupLocations } from "@/app/hooks/useIncidentTeam";
import {
  Mic,
  MicOff,
  PhoneOff,
  Clock,
  MapPin,
  BellRing,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Radio,
  ShieldAlert,
  Users,
} from "lucide-react";
import { CATEGORY_CONFIG, toCategoryKey } from "./call-configs";

// The map is client-only because Leaflet needs `window`.
const CallMap = dynamic(() => import("@/components/call/call-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">
      Loading map…
    </div>
  ),
});

// "just now" style label, e.g. "42 seconds ago", "3 minutes ago"
function formatAgo(iso: string, nowMs: number) {
  const diff = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff} second${diff === 1 ? "" : "s"} ago`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleString("en-PH");
}

// Responder branch tag colors. Branch comes from tbl_responder.branch.
const BRANCH_STYLE: Record<string, string> = {
  BFP: "border-red-200 bg-red-50 text-red-600",
  BHERT: "border-emerald-200 bg-emerald-50 text-emerald-700",
  BPSO: "border-blue-200 bg-blue-50 text-blue-700",
};

const branchClass = (branch: string | null) =>
  BRANCH_STYLE[branch ?? ""] ?? "border-slate-200 bg-slate-50 text-slate-600";

// "on-standby" -> "On standby". Shows the raw status if the enum changes.
const formatStatus = (status: string | null | undefined) => {
  if (!status) return "—";
  const spaced = status.replace(/[-_]/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

type BusyAction = "notify" | "false" | "leave" | null;
type Tab = "overview" | "general" | "medical";

export default function OperatorCallPage({
  params,
}: {
  params: Promise<{ "room-id": string }>;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { "room-id": roomId } = use(params);
  const token = searchParams.get("token");
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880";

  if (!token) {
    return (
      <div className="flex h-dvh items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-red-600">
            Authorization Error
          </p>
          <p className="text-sm text-slate-600">
            Operator credentials token is missing or expired.
          </p>
        </div>
      </div>
    );
  }

  return (
    <LiveKitRoom
      video={false}
      audio={true}
      token={token}
      serverUrl={serverUrl}
      connectOptions={{ autoSubscribe: true }}
      onDisconnected={() => router.push("/operator/dashboard")}
      className="flex h-dvh flex-col bg-slate-50 font-sans text-slate-800 antialiased"
    >
      <OperatorCallInterface roomId={roomId} />
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

function OperatorCallInterface({ roomId }: { roomId: string }) {
  const { confirm, notify, dialog } = useAppDialog("operator");
  const requestId = parseInt(roomId.split("-").at(1) ?? "0", 10);

  const participants = useParticipants();
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notified, setNotified] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const { start, stopSession, finalize, clear } = useCallRecorder(room, requestId);
  const [confirmFalse, setConfirmFalse] = useState(false);

  // ---- Shared call presence -------------------------------------------------
  const [supabase] = useState(() => createClient());
  const [presenceChannel, setPresenceChannel] = useState<RealtimeChannel | null>(null);

  useEffect(() => {
    const channel = supabase.channel(`call-presence:${roomId}`, {
      config: {
        presence: {
          key: `operator-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
        },
      },
    });

    channel.subscribe((subStatus) => {
      if (subStatus === "SUBSCRIBED") setPresenceChannel(channel);
    });

    return () => {
      setPresenceChannel(null);
      supabase.removeChannel(channel);
    };
  }, [supabase, roomId]);

  const roomConnected = connectionState === ConnectionState.Connected;

  // ---- Live map: resident, responder, and this operator's own position ------
  const { mine: operatorFix, resident: residentFix, responder: responderFix } =
    useOperatorLocations(supabase, roomId, roomConnected);
  const backupFixes = useBackupLocations(supabase, requestId > 0 ? requestId : null);

  // ---- Call summary from Supabase -------------------------------------------
  // Reloads when the emergency row changes, e.g. when a responder claims the call.
  const [summary, setSummary] = useState<OperatorCallSummary | null>(null);

  useEffect(() => {
    let cancelled = false;

    const load = () => {
      getOperatorCallSummary(requestId).then((res) => {
        if (!cancelled && res.success) setSummary(res.data);
      });
    };
    load();

    const channel = supabase
      .channel(`emergency-row-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tbl_emergency_req",
          filter: `id=eq.${requestId}`,
        },
        () => load()
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, requestId]);

  // Pinned: the emergency is at the pin, so the resident shows at their reporting GPS (not live).
  // Not pinned: the resident's live location, falling back to the reporting GPS until it arrives.
  const incident = summary?.isPinned ? summary.pinned : null;
  const residentPin = summary?.isPinned
    ? summary.reporter
    : residentFix ?? summary?.reporter ?? null;

  const category = summary ? CATEGORY_CONFIG[toCategoryKey(summary.category)] : null;
  const caller = summary?.caller ?? null;
  const medical = summary?.medical ?? null;
  const warnings = summary?.warnings ?? [];

  useEffect(() => {
    if (!presenceChannel || !roomConnected) return;
    presenceChannel.track({ role: "operator", at: Date.now() });
    return () => {
      presenceChannel.untrack();
    };
  }, [presenceChannel, roomConnected]);

  // ---- Notes: local draft on every keystroke, database only on Notify -------
  const notesKey = `operator-notes-${requestId}`;
  const [notes, setNotes] = useState("");
  const [notesLoaded, setNotesLoaded] = useState(false);

  useEffect(() => {
    let initial = "";
    try {
      initial = localStorage.getItem(notesKey) ?? "";
    } catch {}
    setNotes(initial);
    setNotesLoaded(true);
  }, [notesKey]);

  const handleNotesChange = (value: string) => {
    setNotes(value);
    try {
      localStorage.setItem(notesKey, value);
    } catch {}
  };

  // ---- Krisp noise filter ---------------------------------------------------
  const micTrack = localParticipant?.getTrackPublication(Track.Source.Microphone);
  const { isNoiseFilterEnabled, setNoiseFilterEnabled, isNoiseFilterPending } =
    useKrispNoiseFilter();

  useEffect(() => {
    if (micTrack && !isNoiseFilterEnabled && !isNoiseFilterPending) {
      setNoiseFilterEnabled(true).catch((err) => {
        console.warn("Krisp noise filter not supported or failed to load:", err);
      });
    }
  }, [micTrack, isNoiseFilterEnabled, isNoiseFilterPending, setNoiseFilterEnabled]);

  // ---- Recording ------------------------------------------------------------
  useEffect(() => {
    if (room?.state === "connected") start();
  }, [room?.state, start]);

  useEffect(() => {
    return () => {
      stopSession().catch((e) => console.error("Stop on unmount failed:", e));
    };
  }, [stopSession]);

  useEffect(() => {
    const timer = setInterval(() => setTime((p) => p + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // ---- Block navigation while notify is uploading ---------------------------
  useEffect(() => {
    if (busy !== "notify") return;

    const warnBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
      notify("Please wait a moment while the call recording finishes uploading.");
    };
    const handleLinkClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement).closest("a");
      if (anchor && anchor.href && !anchor.target) {
        e.preventDefault();
        e.stopPropagation();
        notify("Please wait a moment while the call recording finishes uploading.");
      }
    };

    window.addEventListener("beforeunload", warnBeforeUnload);
    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", handlePopState);
    document.addEventListener("click", handleLinkClick, true);

    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [busy, notify]);

  // ---- Derived values -------------------------------------------------------
  const isMuted = !isMicrophoneEnabled;

  const formatTime = (s: number) =>
    Math.floor(s / 60).toString().padStart(2, "0") +
    ":" +
    (s % 60).toString().padStart(2, "0");

  const isResidentConnected = participants.some((p) =>
    p.identity?.startsWith("Resident-")
  );

   const participantNames = participants
    .map((p) =>
      p.identity?.startsWith("Resident-")
        ? "Resident " + (p.identity.split("-").at(1) ?? "")
        : p.identity
    )
    .join(", ");
  // ---- Actions --------------------------------------------------------------
  const toggleMute = async () => {
    await localParticipant.setMicrophoneEnabled(isMuted);
  };

  // Leave without finalizing. Audio and notes stay on this device until Notify or False Alarm.
  const handleLeave = async () => {
    if (busy) return;
    setBusy("leave");
    await stopSession();
    await room.disconnect();
  };

  // Order: finalize the recording, save the record with the notes, alert responders,
  // then process the recording in the background.
  const handleNotify = async () => {
    if (busy || notified) return;

    const noteText = notes.trim();
    const ok = await confirm(
      noteText
        ? "Alert every responder on this emergency now? They will receive your notes."
        : "Alert every responder on this emergency now? No notes have been written yet.",
      {
        title: "Notify responders?",
        confirmLabel: "Notify responders",
        detail: noteText || undefined,
      },
    );
    if (!ok) return;

    setBusy("notify");
    setError(null);

    let step = "Finalizing the recording";
    try {
      const storagePath = await finalize();

      step = "Saving the record";
      const created = await createCallRecord(requestId, notes, storagePath ?? null);
      if (!created.success) throw new Error(created.error);

      step = "Notifying responders";
      const res = await notifyResponder(requestId);
      if (!res.success) throw new Error(res.error ?? "Unknown error");

      if (storagePath) {
        step = "Scheduling recording processing";
        const proc = await processCallRecording(requestId, storagePath);
        if (!proc.success) {
          console.error("Failed to schedule background recording job:", proc.error);
        }
      }

      await clear().catch((e) => console.error("Local cleanup failed:", e));
      try {
        localStorage.removeItem(notesKey);
      } catch {}

      setNotified(true);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Notify failed at "${step}":`, err);
      setError(
        `${step} failed: ${message}. Your notes and recording are still on this device. Try again.`
      );
      start();
    } finally {
      setBusy(null);
    }
  };

 const requestFalseAlarm = () => {
  if (busy) return;
  setConfirmFalse(true);
};

const handleFalseAlarm = async () => {
  if (busy) return;
  setConfirmFalse(false);
  setBusy("false");
  setError(null);
  try {
    await stopSession();
    await discardFalseAlarm(requestId, null);
    await clear().catch((e) => console.error("Local cleanup failed:", e));
    try {
      localStorage.removeItem(notesKey);
    } catch {}
    await room.disconnect();
  } catch (err) {
    console.error("False alarm failed:", err);
    setError("Could not mark this as a false alarm. Please try again.");
    setBusy(null);
    start();
  }
};

  const tabs: { key: Tab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "general", label: "General Information" },
    { key: "medical", label: "Medical History" },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {dialog}
      {/* Top bar */}
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 md:px-8">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="text-sm font-bold text-slate-900">Emergency Call</h1>
            <span className="hidden h-5 w-px bg-slate-200 sm:block" />
            <span className="hidden truncate text-sm text-slate-500 sm:block">
              {caller?.name ?? "Loading…"}
            </span>
            <span
              className={
                "flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium " +
                (isResidentConnected
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700")
              }
            >
              <Radio className={"h-3.5 w-3.5 " + (isResidentConnected ? "animate-pulse" : "")} />
              {isResidentConnected ? "Connected" : "Standby"}
              <span className="text-slate-300">•</span>
              <Clock className="h-3 w-3" />
              <span className="font-mono">{formatTime(time)}</span>
            </span>
            <span className="hidden items-center gap-1 rounded-full border border-indigo-200/70 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-900 md:inline-flex">
              <Sparkles className="h-3 w-3" />
              {isNoiseFilterEnabled ? "Krisp active" : "Krisp syncing"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleMute}
              disabled={!!busy}
              aria-pressed={isMuted}
              title={isMuted ? "Unmute mic" : "Mute mic"}
              className={
                "flex h-9 w-9 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 " +
                (isMuted
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
              }
            >
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <button
              onClick={handleLeave}
              disabled={!!busy}
              title="Leave call (recording is kept until you notify or mark it)"
              className="flex h-9 items-center gap-2 rounded-lg bg-red-500 px-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-600 disabled:opacity-50"
            >
              <PhoneOff className="h-4 w-4" />
              <span className="hidden sm:inline">End Call</span>
            </button>
          </div>
        </div>
      </header>

      {/* Body */}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl gap-6 p-4 md:grid-cols-2 md:p-8">
          {/* Left column */}
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Category:</span>
                {category ? (
                  <span
                    className={
                      "rounded-md border px-2 py-0.5 text-[11px] font-semibold " + category.badgeClass
                    }
                  >
                    {category.label}
                  </span>
                ) : (
                  <span className="text-slate-400">Loading…</span>
                )}
              </div>

              <div className="mt-4 flex gap-5 border-b border-slate-100 text-xs">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key)}
                    className={
                      "-mb-px border-b-2 pb-2 transition-colors " +
                      (tab === t.key
                        ? "border-red-500 font-semibold text-red-600"
                        : "border-transparent text-slate-400 hover:text-slate-600")
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {tab === "overview" && (
                <div className="mt-4 space-y-3 text-sm">
                  <Field label="Status" value={summary ? formatStatus(summary.status) : "Loading…"} />
                  <Field
                    label="Pinned"
                    value={summary ? (summary.isPinned ? "Yes" : "No") : "—"}
                    valueClass={summary?.isPinned ? "text-orange-600" : "text-slate-500"}
                  />
                  <Field
                    label="Location"
                    value={
                      summary
                        ? summary.isPinned
                          ? "Pinned by resident"
                          : "Resident's live location"
                        : "—"
                    }
                  />
                   {summary?.createdAt && (
                    <Field
                      label="Reported"
                      value={`${formatAgo(summary.createdAt, Date.now())} (${new Date(
                        summary.createdAt
                      ).toLocaleTimeString("en-PH")})`}
                    />
                  )}

                  <div className="border-t border-slate-100 pt-3">
                    <p className="mb-2 text-xs text-slate-400">Resident's description:</p>
                    <p className="whitespace-pre-wrap text-slate-700">
                      {summary
                        ? summary.residentDescription?.trim() || "No description provided."
                        : "Loading…"}
                    </p>
                  </div>
                </div>
              )}

              {tab === "general" && (
                <div className="mt-4 space-y-3 text-sm">
                  <Field label="Name" value={caller?.name ?? "Loading…"} />
                  <Field label="Age" value={caller?.age != null ? `${caller.age} years old` : "—"} />
                  <Field label="Phone" value={caller?.phone ?? "—"} />
                  <div className="border-t border-slate-100 pt-3" />
                  <Field
                    label="Permanent address"
                    value={
                      caller?.hasPermanentAddress == null
                        ? "—"
                        : caller.hasPermanentAddress
                        ? "Yes"
                        : "No"
                    }
                    valueClass={caller?.hasPermanentAddress ? "text-emerald-600" : "text-slate-500"}
                  />
                  <Field label="Current address" value={caller?.currentAddress ?? "—"} />
                </div>
              )}

              {tab === "medical" && (
                <div className="mt-4 text-sm">
                  {summary ? (
                    medical ? (
                      <div className="space-y-3">
                        <Field
                          label="Has history"
                          value={medical.hasHistory ? "Yes" : "No"}
                          valueClass={medical.hasHistory ? "text-amber-700" : "text-slate-500"}
                        />

                        {medical.hasHistory && medical.description?.trim() && (
                          <p className="whitespace-pre-wrap text-slate-700">
                            {medical.description.trim()}
                          </p>
                        )}

                        {(medical.emergencyPerson || medical.emergencyContactNumber) && (
                          <div className="space-y-3 border-t border-slate-100 pt-3">
                            {medical.emergencyPerson && (
                              <Field label="Emergency contact" value={medical.emergencyPerson} />
                            )}
                            {medical.emergencyContactNumber && (
                              <Field label="Contact number" value={medical.emergencyContactNumber} />
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">No medical record on file.</p>
                    )
                  ) : (
                    <p className="text-xs text-slate-400">Loading…</p>
                  )}
                </div>
              )}

              {(tab === "general" || tab === "medical") && warnings.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <p className="mb-1 font-semibold">Some details could not be loaded:</p>
                  {warnings.map((w) => (
                    <p key={w}>{w}</p>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-2 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-slate-600">Notes</span>
                <span className="text-[11px] text-slate-400">
                  Saved on this device. Sent to responders when you notify.
                </span>
              </div>
              <textarea
                value={notes}
                onChange={(e) => handleNotesChange(e.target.value)}
                disabled={!notesLoaded || !!busy || notified}
                maxLength={5000}
                rows={4}
                placeholder="Enter notes here"
                className="block min-h-48 w-full flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:border-indigo-900 focus:outline-none disabled:opacity-60"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">{notes.length} / 5000</p>
            </section>
          </div>

          {/* Right column */}
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Location Tracking</span>
                <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700">
                  Caller Location
                </span>
              </div>
              <div className="overflow-hidden rounded-xl">
                <CallMap
                  incident={incident}
                  resident={residentPin}
                  responder={responderFix}
                  backups={backupFixes}
                  operator={operatorFix}
                />
              </div>
              {!operatorFix && (
                <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-amber-600">
                  <MapPin className="h-3 w-3" />
                  Waiting for your GPS fix…
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
                {summary?.isPinned && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> Emergency (pinned)
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Resident
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Responder
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-violet-600" /> You
                </span>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="mb-3 text-xs font-semibold text-slate-600">Responder Status</p>
              <div className="space-y-2 text-sm">
                <Field
                  label="Claimed"
                  value={summary?.claimed ? "Yes" : "No"}
                  valueClass={summary?.claimed ? "text-emerald-600" : "text-slate-500"}
                />
                {summary?.responder && (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400">Claimed by:</span>
                    <span className="font-medium text-slate-800">{summary.responder.name}</span>
                    {summary.responder.branch && (
                      <span
                        className={
                          "rounded-md border px-2 py-0.5 text-[11px] font-semibold " +
                          branchClass(summary.responder.branch)
                        }
                      >
                        {summary.responder.branch}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-2 text-xs text-slate-500">
                  Live participants ({participants.length})
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <Users className="h-4 w-4 shrink-0 text-slate-500" />
                  <span className="truncate font-mono text-xs text-slate-700">
                    {participantNames || "Connecting..."}
                  </span>
                </div>
              </div>
            </section>

            {/* Actions */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              {error && (
                <div
                  role="alert"
                  className="mb-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {notified && (
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Responders have been notified. You can stay on the line.</span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  onClick={requestFalseAlarm}
                  disabled={!!busy || notified}
                  className="flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                  {busy === "false" ? "Marking..." : "False alarm / prank"}
                </button>

                <button
                  onClick={handleNotify}
                  disabled={!!busy || notified}
                  className="flex items-center justify-center gap-2 rounded-xl bg-indigo-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-950 disabled:opacity-50"
                >
                  {busy === "notify" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <BellRing className="h-4 w-4" />
                  )}
                  {notified
                    ? "Responders notified"
                    : busy === "notify"
                    ? "Notifying responder..."
                    : "Notify responder"}
                </button>
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                <ShieldAlert className="h-3 w-3" />
                Recording is active while this call is open.
              </div>
            </section>
          </div>
        </div>
        
      </main>
      {confirmFalse && (
        <ConfirmModal
          onCancel={() => setConfirmFalse(false)}
          onConfirm={handleFalseAlarm}
        />
        )}
    </div>
  );
}

function Field({
  label,
  value,
  valueClass = "text-slate-800",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="w-36 shrink-0 text-xs text-slate-400">{label}:</span>
      <span className={"font-medium " + valueClass}>{value}</span>
    </div>
  );
}

function ConfirmModal({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="false-alarm-title"
        aria-describedby="false-alarm-desc"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>

        <h2 id="false-alarm-title" className="text-base font-bold text-slate-900">
          Mark as false alarm?
        </h2>
        <p id="false-alarm-desc" className="mt-2 text-sm leading-relaxed text-slate-600">
          This marks the request as cancelled and delete its recording. This action can't be undone.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-red-700"
          >
            <Trash2 className="h-4 w-4" />
            Yes, mark it
          </button>
        </div>
      </div>
    </div>
  );
}