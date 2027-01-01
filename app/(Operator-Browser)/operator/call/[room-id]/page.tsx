"use client";

import { use, useState, useEffect } from "react";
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
import { ConnectionState } from "livekit-client";
import {
  createCallRecord,
  notifyResponder,
  processCallRecording,
  discardFalseAlarm,
} from "@/app/actions/livekit";
import { useCallRecorder } from "@/app/hooks/useCallRecorder";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { Track } from "livekit-client";
import { createClient } from "@/utils/supabase/client";
import {
  ShieldAlert,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Users,
  Sparkles,
  Clock,
  MapPin,
  BellRing,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { usePreviewMode } from "@/lib/usePreviewMode";
import { getEmergencyTheme } from "@/lib/emergency-theme";
type BusyAction = "notify" | "false" | "leave" | null;

export default function OperatorCallPage({
  params,
}: {
  params: Promise<{ "room-id": string }>;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { "room-id": roomId } = use(params);
  const previewMode = usePreviewMode();
  const token = searchParams.get("token") || (previewMode ? "preview" : null);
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
      connect={!previewMode}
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
  const requestId = parseInt(roomId.split("-").at(1) ?? "0", 10);
  const previewMode = usePreviewMode();
  const searchParams = useSearchParams();
  const previewCategory = searchParams.get("category");

  const participants = useParticipants();
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notified, setNotified] = useState(false);
  const [category, setCategory] = useState<string | null>(previewCategory);
  const emergencyTheme = getEmergencyTheme(category);
  const { start, stopSession, finalize, clear } = useCallRecorder(room, requestId);

  // ---- Shared call presence -------------------------------------------------
  const [supabase] = useState(() => createClient());
  const [presenceChannel, setPresenceChannel] = useState<RealtimeChannel | null>(null);

  useEffect(() => {
    if (previewMode) return;
    supabase
      .from("tbl_emergency_req")
      .select("category")
      .eq("id", requestId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.category) setCategory(data.category);
      });
  }, [previewMode, requestId, supabase]);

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
  // then transcribe. Responders see the record before they're alerted.
    const handleNotify = async () => {
    if (busy || notified) return;
    setBusy("notify");
    setError(null);

      if (previewMode) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
        setNotified(true);
        setBusy(null);
        return;
      }

    let step = "Finalizing the recording";
    try {
      const storagePath = await finalize();

      step = "Saving the record";
      const created = await createCallRecord(requestId, notes, storagePath ?? null);
      if (!created.success) throw new Error(created.error);

      step = "Notifying responders";
      const res = await notifyResponder(requestId);
      if (!res.success) throw new Error(res.error ?? "Unknown error");

      // Triggers Next.js `after()` on the server and returns immediately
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
    useEffect(() => {
    if (busy !== "notify") return;
    const warnBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [busy]);
    useEffect(() => {
    if (busy !== "notify") return;
    const warnBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [busy]);

  // Block browser Back button & in-app <Link> clicks while uploading
  useEffect(() => {
    if (busy !== "notify") return;

    const handlePopState = () => {
      window.history.pushState(null, "", window.location.href);
      alert("Please wait a moment while the call recording finishes uploading.");
    };

    const handleLinkClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement).closest("a");
      if (anchor && anchor.href && !anchor.target) {
        e.preventDefault();
        e.stopPropagation();
        alert("Please wait a moment while the call recording finishes uploading.");
      }
    };

    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", handlePopState);
    document.addEventListener("click", handleLinkClick, true);

    return () => {
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [busy]);


  const handleFalseAlarm = async () => {
    if (busy) return;
    if (
      !window.confirm(
        "Mark this call as a prank / false alarm? This deletes the request and its recording."
      )
    )
      return;
    if (previewMode) {
      setError("False alarms are disabled in preview mode.");
      return;
    }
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

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={{ background: emergencyTheme.light }}
    >
      {/* Header: always visible */}
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 md:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-900 text-white">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">
                  Emergency Response Panel
                </h1>
                <span className="hidden items-center gap-1 rounded-full border border-indigo-200/70 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-900 sm:inline-flex">
                  <Sparkles className="h-3 w-3" />
                  {isNoiseFilterEnabled ? "Krisp active" : "Krisp syncing"}
                </span>
              </div>
              <p className="mt-0.5 font-mono text-xs text-slate-500">CHANNEL // {roomId}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span
                className={
                  "h-2.5 w-2.5 rounded-full " +
                  (isResidentConnected ? "animate-pulse bg-emerald-500" : "bg-amber-400")
                }
              />
              <span className="text-xs font-semibold text-slate-700">
                {isResidentConnected ? "Feed active" : "Line standby"}
              </span>
              <span className="text-slate-300">|</span>
              <span className="flex items-center gap-1 font-mono text-xs font-bold text-indigo-950">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                {formatTime(time)}
              </span>
            </div>

            <button
              onClick={handleLeave}
              disabled={!!busy}
              title="Leave call (recording is kept until you notify or mark it)"
              className="flex items-center justify-center rounded-xl border border-red-200 bg-red-50 p-2.5 text-red-600 transition-colors hover:bg-red-100 disabled:opacity-50"
            >
              <PhoneOff className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrolling body: cards and notes. Only this area scrolls. */}
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
          <div className="grid gap-5 md:grid-cols-2">
            {/* Session info */}
            <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                  Session info
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-600">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
                  REC ON
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                <div>
                  <p className="text-[11px] text-slate-400">Incident feed room</p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-slate-800">{roomId}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Connection</p>
                  <p className="mt-0.5 truncate text-sm font-medium text-slate-700">
                    LiveKit routing stream
                  </p>
                </div>
              </div>

              <div className="mt-auto rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-4 text-center">
                <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-indigo-900/10 text-indigo-900">
                  <MapPin className="h-4 w-4" />
                </div>
                <p className="text-sm font-semibold text-slate-800">Live location tracking</p>
                <p className="mt-1 text-xs text-slate-500">
                  Resident GPS coordinates will appear here.
                </p>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <p className="mb-2 text-xs font-medium text-slate-500">
                  Live participants ({participants.length})
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2">
                  <Users className="h-4 w-4 shrink-0 text-indigo-900" />
                  <span className="truncate font-mono text-xs text-slate-700">
                    {participantNames || "Connecting..."}
                  </span>
                </div>
              </div>
            </section>

            {/* Resident status */}
            <section className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
              <div
                className={
                  "mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border " +
                  (isResidentConnected
                    ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                    : "border-slate-200 bg-slate-100 text-slate-400")
                }
              >
                <Radio className={"h-8 w-8 " + (isResidentConnected ? "animate-pulse" : "")} />
              </div>

              <p className="text-lg font-bold text-slate-900">
                {isResidentConnected ? "Incoming resident audio" : "Awaiting resident"}
              </p>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
                {isResidentConnected
                  ? "Channel open. Recording and noise suppression are active."
                  : "Waiting for the resident to connect to this line."}
              </p>

              {isResidentConnected && (
                <div className="mt-5 flex h-10 items-center gap-1.5 rounded-full border border-indigo-100 bg-indigo-50/80 px-5 py-2">
                  {[0.4, 0.8, 0.5, 0.9, 0.3, 0.7, 0.4, 0.8, 0.6].map((op, i) => (
                    <div
                      key={i}
                      style={{ animationDelay: i * 120 + "ms", opacity: op }}
                      className="h-full w-1.5 animate-pulse rounded-full bg-indigo-900"
                    />
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Operator notes: fixed height, scrolls inside itself */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                Operator notes
              </span>
              <span className="text-right text-[11px] text-slate-400">
                Saved on this device. Sent to responders when you notify.
              </span>
            </div>
            <textarea
              value={notes}
              onChange={(e) => handleNotesChange(e.target.value)}
              disabled={!notesLoaded || !!busy || notified}
              maxLength={5000}
              rows={4}
              placeholder="Log what the resident reports, location details, actions taken..."
              className="block h-32 w-full resize-none overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:border-indigo-900 focus:outline-none disabled:opacity-60"
            />
            <p className="mt-1 text-right text-[11px] text-slate-400">{notes.length} / 5000</p>
          </section>
        </div>
      </main>

      {/* Footer: always visible, never pushed off screen */}
      <footer className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 md:px-8">
        <div className="mx-auto max-w-5xl">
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
              <span>
                Responders have been notified. You can stay on the line.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              onClick={toggleMute}
              disabled={!!busy}
              aria-pressed={isMuted}
              className={
                "flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-50 " +
                (isMuted
                  ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100")
              }
            >
              {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {isMuted ? "Unmute mic" : "Mute mic"}
            </button>

            <button
              onClick={handleFalseAlarm}
              disabled={!!busy || notified}
              className="flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              {busy === "false" ? "Marking..." : "False alarm / prank"}
            </button>

            <button
              onClick={handleNotify}
              disabled={!!busy || notified}
              className="flex items-center justify-center gap-2 rounded-xl border border-indigo-900 bg-indigo-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-950 disabled:opacity-50"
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
        </div>
      </footer>
    </div>
  );
}