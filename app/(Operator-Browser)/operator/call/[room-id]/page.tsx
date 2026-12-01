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
  notifyResponder,
  processCallRecording,
  discardFalseAlarm,
  saveOperatorNotes,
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
} from "lucide-react";

type BusyAction = "notify" | "false" | "leave" | null;

function MapPlaceholder() {
  return (
    <div
      role="img"
      aria-label="Live location tracking map placeholder"
      className="my-4 flex min-h-48 flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-5 text-center"
    >
      <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-indigo-900/10 text-indigo-900">
        <MapPin className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-slate-800">Live Location Tracking</p>
      <p className="mt-1 text-xs text-slate-500 max-w-xs">
        Map placeholder. Resident GPS coordinates will appear here.
      </p>
    </div>
  );
}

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
      <div className="flex h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="font-bold tracking-wider uppercase text-xs text-red-600 mb-2">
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
    <main className="min-h-screen bg-slate-50 text-slate-800 font-sans antialiased">
      <LiveKitRoom
        video={false}
        audio={true}
        token={token}
        serverUrl={serverUrl}
        connectOptions={{ autoSubscribe: true }}
        onDisconnected={() => router.push("/operator/dashboard")}
      >
        <OperatorCallInterface roomId={roomId} />
        <RoomAudioRenderer />
      </LiveKitRoom>
    </main>
  );
}

function OperatorCallInterface({ roomId }: { roomId: string }) {
  const requestId = parseInt(roomId.split("-").at(1) ?? "0", 10);

  const participants = useParticipants();
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);
  const [notified, setNotified] = useState(false);
  const { start, stopSession, finalize, clear } = useCallRecorder(room, requestId);

  // ---- Shared call presence -------------------------------------------------
  // Announces the operator on the same channel the resident and responder read.
  // Only tracked while this device is actually connected to the LiveKit room.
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
  // Every join starts a new recording session. Earlier sessions are kept in IndexedDB.
  useEffect(() => {
    if (room?.state === "connected") start();
  }, [room?.state, start]);

  // Stop the recorder if the page unmounts, including unplanned disconnects.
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

  // Save notes, stitch and upload the recording, set the request to on-standby,
  // alert responders, and transcribe. The room stays open and the operator stays on the line.
  const handleNotify = async () => {
    if (busy) return;
    setBusy("notify");
    setError(null);
    try {
      const storagePath = await finalize();

      const saved = await saveOperatorNotes(requestId, notes);
      if (!saved.success) throw new Error(saved.error ?? "Could not save notes");

      const res = await notifyResponder(requestId);
      if (!res.success) throw new Error(res.error ?? "Notify failed");

      if (storagePath) await processCallRecording(requestId, storagePath);

      await clear().catch((e) => console.error("Local cleanup failed:", e));
      try {
        localStorage.removeItem(notesKey);
      } catch {}

      setNotified(true);
      setBusy(null);
    } catch (err) {
      console.error("Notify responder failed:", err);
      setError(
        "Could not send the notification. The recording and notes are still saved on this device. Please try again."
      );
      setBusy(null);
      start();
    }
  };

  const handleFalseAlarm = async () => {
    if (busy) return;
    if (
      !window.confirm(
        "Mark this call as a prank / false alarm? This deletes the request and its recording."
      )
    )
      return;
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
    <div className="flex flex-col min-h-screen max-w-5xl mx-auto p-6 md:p-10 justify-between gap-6">
      {/* Top Dispatch Header */}
      <header className="flex flex-wrap justify-between items-center gap-4 w-full bg-white border border-slate-200/80 rounded-2xl px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-900 text-white shadow-xs">
            <ShieldAlert className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                Emergency Response Panel
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-900 border border-indigo-200/70">
                <Sparkles className="w-3 h-3" />
                {isNoiseFilterEnabled ? "Krisp AI Active" : "Krisp Syncing"}
              </span>
            </div>
            <p className="text-xs font-mono text-slate-500 mt-0.5">CHANNEL // {roomId}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50">
            <span
              className={
                "w-2.5 h-2.5 rounded-full " +
                (isResidentConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-400")
              }
            />
            <span className="text-xs font-semibold text-slate-700">
              {isResidentConnected ? "Feed Active" : "Line Standby"}
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-xs font-mono font-bold text-indigo-950 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {formatTime(time)}
            </span>
          </div>

          <button
            onClick={handleLeave}
            disabled={!!busy}
            title="Leave Call (recording is kept until you notify or mark it)"
            className="flex items-center justify-center p-2.5 rounded-xl border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors duration-150 cursor-pointer shadow-xs disabled:opacity-50"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Two-Column Call Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-auto items-stretch w-full">
        {/* Left Card: Session & Location */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                Session Info
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 rounded-full bg-red-600 animate-pulse" />
                REC ON
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
              <div>
                <p className="text-[11px] text-slate-400">Incident Feed Room</p>
                <p className="text-sm font-bold font-mono text-slate-800 mt-0.5">{roomId}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Connection Link</p>
                <p className="text-sm font-medium text-slate-700 truncate mt-0.5">
                  LiveKit Routing Stream
                </p>
              </div>
            </div>
          </div>

          <MapPlaceholder />

          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-2">
              Live Participants ({participants.length})
            </p>
            <div className="flex items-center gap-2 text-sm bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
              <Users className="w-4 h-4 text-indigo-900 shrink-0" />
              <span className="truncate text-xs font-mono text-slate-700">
                {participantNames || "Connecting..."}
              </span>
            </div>
          </div>
        </div>

        {/* Right Card: Live Audio Viewport */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm flex flex-col items-center justify-center min-h-72 relative overflow-hidden">
          <div
            className={
              "mb-5 flex h-16 w-16 items-center justify-center rounded-2xl " +
              (isResidentConnected
                ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                : "bg-slate-100 text-slate-400 border border-slate-200")
            }
          >
            <Radio className={"w-8 h-8 " + (isResidentConnected ? "animate-pulse" : "")} />
          </div>

          <p className="text-lg font-bold text-slate-900 text-center">
            {isResidentConnected ? "Incoming Resident Audio Secure" : "Awaiting Resident Stream"}
          </p>
          <p className="text-sm text-slate-500 text-center mt-1.5 max-w-sm leading-relaxed">
            {isResidentConnected
              ? "All channels open. Dual-channel recording & Krisp noise suppression active."
              : "System open. Waiting for resident dispatch handshake."}
          </p>

          {isResidentConnected && (
            <div className="flex items-center gap-1.5 h-10 mt-7 px-5 py-2 rounded-full bg-indigo-50/80 border border-indigo-100">
              {[0.4, 0.8, 0.5, 0.9, 0.3, 0.7, 0.4, 0.8, 0.6].map((op, i) => (
                <div
                  key={i}
                  style={{ animationDelay: i * 120 + "ms", opacity: op }}
                  className="w-1.5 bg-indigo-900 rounded-full h-full animate-pulse"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Operator Notes */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
            Operator Notes
          </span>
          <span className="text-[11px] text-slate-400">
            Saved on this device. Sent to responders when you notify.
          </span>
        </div>
        <textarea
          value={notes}
          onChange={(e) => handleNotesChange(e.target.value)}
          disabled={!notesLoaded || !!busy}
          maxLength={5000}
          rows={5}
          placeholder="Log what the resident reports, location details, actions taken..."
          className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:border-indigo-900 focus:outline-none disabled:opacity-60"
        />
      </div>

      {/* Bottom Controls Footer */}
      <footer className="flex flex-col items-center gap-3 pt-5 border-t border-slate-200/80 w-full">
        <div className="flex flex-wrap justify-center gap-4 w-full">
          <button
            onClick={toggleMute}
            disabled={!!busy}
            aria-pressed={isMuted}
            className={
              "flex items-center gap-2.5 px-6 py-3 rounded-xl border text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 " +
              (isMuted
                ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100")
            }
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {isMuted ? "Unmute Mic" : "Mute Mic"}
          </button>

          <button
            onClick={handleFalseAlarm}
            disabled={!!busy}
            className="flex items-center gap-2.5 px-6 py-3 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-sm font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            {busy === "false" ? "Marking..." : "False Alarm / Prank"}
          </button>

          <button
            onClick={handleNotify}
            disabled={!!busy || notified}
            className="flex items-center gap-2.5 px-7 py-3 rounded-xl border border-indigo-900 bg-indigo-900 text-white hover:bg-indigo-950 text-sm font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <BellRing className="w-4 h-4" />
            {notified
              ? "Responders Notified"
              : busy === "notify"
              ? "Notifying Responder..."
              : "Notify Responder"}
          </button>
        </div>

        {error && <p className="text-xs text-red-600 text-center max-w-md">{error}</p>}
      </footer>
    </div>
  );
}