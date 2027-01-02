"use client";

import { use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { Track } from "livekit-client";
import { createClient } from "@/utils/supabase/client";
import { getActiveEmergencyCall } from "@/app/actions/resident";
import CallShell from "@/components/call/call-shell";
import type { LatLng } from "@/app/hooks/useLiveLocation";

const DASHBOARD = "/pwa/resident/dashboard";
const SNAPSHOT_MS = 60000;

// Statuses that end the call for the resident, with the message shown on the ended screen.
const ENDED_MESSAGES: Record<string, string> = {
  resolved: "This emergency has been resolved.",
  cancelled: "This emergency was cancelled.",
};

interface PageProps {
  params: Promise<{ "room-id": string }>;
}

// Only used when the emergency ends. The call itself has no exit.
function Fallback({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-white px-6 text-center text-[#0a0a0a]">
      {children}
      <Link
        href={DASHBOARD}
        className="w-full max-w-xs rounded-2xl bg-[#111] px-4 py-3.5 text-center text-sm font-bold text-white hover:bg-black"
      >
        Back to dashboard
      </Link>
    </div>
  );
}

export default function CallPage({ params }: PageProps) {
  const { "room-id": roomId } = use(params);
  const [supabase] = useState(() => createClient());
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880";
  const emergencyId = Number(roomId.replace("emergency-", ""));
  const callKey = `resident-call-${emergencyId}`;

  const [ended, setEnded] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [autoJoin, setAutoJoin] = useState(false);
  const latestFixRef = useRef<LatLng | null>(null);

  // Records a status and ends the call if the status is terminal.
  const applyStatus = useCallback((next: string) => {
    setStatus(next);
    const message = ENDED_MESSAGES[next];
    if (message) setEnded(message);
  }, []);

  // Set by the report page right before it redirects here. Read once, then cleared,
  // so a refresh or a return to this route shows the join screen instead.
  useEffect(() => {
    if (localStorage.getItem(callKey) === "autojoin") {
      localStorage.setItem(callKey, "joined");
      setAutoJoin(true);
    }
  }, [callKey]);

  // Called by the shell on Join and Rejoin, and on auto-join.
  const fetchSession = useCallback(async (): Promise<
    { token: string; serverUrl: string } | { error: string }
  > => {
    const active = await getActiveEmergencyCall();
    if (!active || active.roomId !== roomId) {
      return { error: "This emergency is no longer active." };
    }
    return { token: active.livekitToken, serverUrl };
  }, [roomId, serverUrl]);

  // Load the current status once. If it is already terminal, show the ended screen
  // right away instead of the join screen.
  useEffect(() => {
    if (Number.isNaN(emergencyId)) return;
    supabase
      .from("tbl_emergency_req")
      .select("status")
      .eq("id", emergencyId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.status) applyStatus(data.status);
      });
  }, [supabase, emergencyId, applyStatus]);

  // Status changes end the call when terminal, and keep the join screen current otherwise.
  useEffect(() => {
    if (Number.isNaN(emergencyId)) return;
    const channel = supabase
      .channel(`resident-call-${emergencyId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tbl_emergency_req", filter: `id=eq.${emergencyId}` },
        (payload) => {
          const next = payload.new?.status as string | undefined;
          if (next) applyStatus(next);
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "tbl_emergency_req", filter: `id=eq.${emergencyId}` },
        () => setEnded("This emergency is no longer active.")
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId, applyStatus]);

  // Durable snapshot only. Live location goes through Realtime in the shell.
  const saveSnapshot = useCallback(async () => {
    const fix = latestFixRef.current;
    if (!fix || Number.isNaN(emergencyId)) return;
    const { error } = await supabase
      .from("tbl_emergency_req")
      .update({
        current_latitude: fix.lat,
        current_longitude: fix.lng,
        updated_at: new Date().toISOString(),
      })
      .eq("id", emergencyId);
    if (error) console.error("Failed to save location snapshot:", error.message);
  }, [supabase, emergencyId]);

  // Called by the shell on every GPS fix. The first fix saves right away.
  const handleFix = useCallback(
    (fix: LatLng) => {
      const isFirst = latestFixRef.current === null;
      latestFixRef.current = fix;
      if (isFirst) saveSnapshot();
    },
    [saveSnapshot]
  );

  useEffect(() => {
    const timer = setInterval(saveSnapshot, SNAPSHOT_MS);
    return () => clearInterval(timer);
  }, [saveSnapshot]);

  // All hooks are above this line.
  if (ended) return <Fallback>{ended}</Fallback>;

  return (
    <main className="h-dvh bg-white font-sans antialiased overflow-hidden select-none">
      <CallShell
        role="resident"
        emergencyId={emergencyId}
        roomKey={roomId}
        supabase={supabase}
        fetchToken={fetchSession}
        autoJoin={autoJoin}
        onJoined={() => {
          try {
            localStorage.setItem(callKey, "joined");
          } catch {}
        }}
        onMyFix={handleFix}
        status={status}
        callPanel={<ResidentCallPanel roomId={roomId} status={status} />}
      />
    </main>
  );
}

function ResidentCallPanel({ roomId, status }: { roomId: string; status: string | null }) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();

  const [time, setTime] = useState(0);

  // Krisp noise filter, enabled once the mic track exists.
  const micTrack = localParticipant?.getTrackPublication(Track.Source.Microphone);
  const { isNoiseFilterEnabled, setNoiseFilterEnabled, isNoiseFilterPending } = useKrispNoiseFilter();

  useEffect(() => {
    if (micTrack && !isNoiseFilterEnabled && !isNoiseFilterPending) {
      setNoiseFilterEnabled(true).catch((err) => {
        console.warn("Krisp failed to load:", err);
      });
    }
  }, [micTrack, isNoiseFilterEnabled, isNoiseFilterPending, setNoiseFilterEnabled]);

  useEffect(() => {
    const timer = setInterval(() => setTime((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const operatorIn = participants.some((p) => p.identity.startsWith("Operator-"));
  const responderIn = participants.some((p) => p.identity.startsWith("Responder-"));
  const active = operatorIn || responderIn;

  // The operator's recording runs from their join until they notify responders,
  // which moves the status from "active" to "on-standby".
  const recording = operatorIn && status === "active";

  const headline = responderIn
    ? "Responder Connected"
    : operatorIn
    ? "Connected to Operator"
    : "Emergency Dispatched";

  const description = responderIn
    ? "A responder has joined. Please stay on the line."
    : operatorIn
    ? "An operator is online. Please speak clearly into your device."
    : "Line open. Waiting for a responder. Do not hang up.";

  const micOn = localParticipant.isMicrophoneEnabled;

  return (
    <div className="flex min-h-full flex-col items-center bg-[#eaf0f7] px-6 py-10 text-center text-[#2f3a49]">
      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="relative mb-8 flex items-center justify-center">
          {active && (
            <div className="absolute inset-0 bg-emerald-500/10 rounded-full w-40 h-40 animate-ping duration-1000" />
          )}
          <div
            className={`w-36 h-36 rounded-full border flex items-center justify-center transition-colors duration-500 bg-linear-to-br from-[#f8faff] to-[#d5deeb] shadow-[9px_10px_20px_rgba(31,47,70,0.16),-5px_-5px_13px_rgba(255,255,255,0.9)] ${
              active ? "border-[#4d9a76] text-[#28724f]" : "border-[#c19a4e] text-[#8c6923]"
            }`}
          >
            <svg
              width="64"
              height="64"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className={active ? "text-emerald-400" : "text-amber-400 animate-pulse"}
            >
              <path d="M3 14c0-4.97 4.03-9 9-9s9 4.03 9 9" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="2" y="13" width="4" height="6" rx="1" fill="currentColor" />
              <rect x="18" y="13" width="4" height="6" rx="1" fill="currentColor" />
            </svg>
          </div>
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-[#202733] transition-all duration-300">
          {headline}
        </h1>

        <p className="text-sm font-mono mt-1 uppercase tracking-widest text-[#147d78]">
          Line ID: {roomId}
        </p>

        <p className="text-sm max-w-xs mt-4 min-h-[40px] leading-relaxed text-[#657386]">
          {description}
        </p>

        {recording && (
          <div className="mt-5 flex max-w-xs items-start gap-2 rounded-2xl border border-[#cf6a0c]/40 bg-[#fff1e0] px-4 py-3 text-left text-xs leading-relaxed text-[#b35708]">
            <span className="mt-1 h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#b52626]" />
            <span>
              <span className="font-bold">This call is being recorded, including your voice.</span>{" "}
              The recording stops when the operator notifies responders.
            </span>
          </div>
        )}

        <div className="mt-6 text-xl font-semibold font-mono tracking-wider text-[#202733]">
          {formatTime(time)}
        </div>

        {/* Krisp status */}
        <div className="mt-6 flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border border-[#b7c3d1] bg-white/60 text-xs font-medium tracking-wide transition-all">
          {isNoiseFilterEnabled ? (
            <>
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
              <span className="text-emerald-400 font-mono uppercase">Krisp Processing Active</span>
            </>
          ) : isNoiseFilterPending ? (
            <>
              <span className="w-1.5 h-1.5 bg-amber-400 rounded-full animate-pulse" />
              <span className="text-amber-400 font-mono uppercase">Initializing Krisp...</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 bg-zinc-600 rounded-full" />
              <span className="text-zinc-500 font-mono uppercase">Krisp Offline</span>
            </>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="mt-10 flex items-center justify-center gap-10 w-full">
        <button
          onClick={() => localParticipant.setMicrophoneEnabled(!micOn)}
          aria-pressed={!micOn}
          className={`w-16 h-16 rounded-full flex items-center justify-center border text-xs font-bold transition-all shadow-[5px_6px_12px_rgba(31,47,70,0.16),-3px_-3px_9px_rgba(255,255,255,0.9)] active:shadow-[inset_4px_4px_8px_rgba(31,47,70,0.16)] ${
            micOn
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
              : "border-zinc-700 bg-zinc-800 text-zinc-400"
          }`}
        >
          {micOn ? "Mute" : "Unmute"}
        </button>

        {/* Disconnecting drops the shell to its Rejoin view. There is no redirect. */}
        <button
          onClick={() => room.disconnect()}
          className={`w-16 h-16 rounded-full border border-[#a42e37] bg-linear-to-br from-[#eb8085] to-[#b4232f] text-white flex items-center justify-center text-xs font-bold hover:bg-rose-500 transition-all shadow-lg shadow-rose-950/40 hover:scale-105 active:scale-95`}
        >
          End
        </button>
      </div>
    </div>
  );
}