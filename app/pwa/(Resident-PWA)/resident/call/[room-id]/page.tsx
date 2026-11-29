"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { Track } from "livekit-client";
import { createClient } from "@/utils/supabase/client";
import CallShell from "@/components/call/call-shell";
import type { LatLng } from "@/app/hooks/useLiveLocation";

import styles from "./page.module.css";

const DASHBOARD = "/pwa/resident/dashboard";
const SNAPSHOT_MS = 60000;

interface PageProps {
  params: Promise<{ "room-id": string }>;
}

export default function CallPage({ params }: PageProps) {
  const { "room-id": roomId } = use(params);
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880";
  const [supabase] = useState(() => createClient());

  // "emergency-42" -> 42
  const emergencyId = Number(roomId.replace("emergency-", ""));
  const latestFixRef = useRef<LatLng | null>(null);

  // Saves the latest GPS fix to SQL. Only used for the durable snapshot, not live tracking.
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

  // Saves every 60 seconds while the screen is open, even after the call ends.
  useEffect(() => {
    const timer = setInterval(saveSnapshot, SNAPSHOT_MS);
    return () => clearInterval(timer);
  }, [saveSnapshot]);

  // All hooks are above this line. Early returns come after them.
  if (!token) {
    return (
      <div className={`${styles.errorPage} flex h-screen items-center justify-center p-4 text-center`}>
        <div className={`${styles.errorPanel} max-w-sm p-6 rounded-2xl`}>
          <p className="text-red-400 font-medium">Error: No access token provided.</p>
        </div>
      </div>
    );
  }

  return (
    <main className={`${styles.page} h-dvh font-sans antialiased overflow-hidden select-none`}>
      <CallShell
        role="resident"
        emergencyId={emergencyId}
        roomKey={roomId}
        supabase={supabase}
        initialToken={token}
        initialServerUrl={serverUrl}
        // Reuses the URL token. If it has expired, Rejoin fails until we add a resident token action.
        fetchToken={async () => ({ token, serverUrl })}
        onExit={() => router.replace(DASHBOARD)}
        onMyFix={handleFix}
        callPanel={<ResidentCallPanel roomId={roomId} />}
      />
    </main>
  );
}

function ResidentCallPanel({ roomId }: { roomId: string }) {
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
    <div className="flex min-h-full flex-col items-center px-6 py-10 text-center">
      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="relative mb-8 flex items-center justify-center">
          {active && (
            <div className="absolute inset-0 bg-emerald-500/10 rounded-full w-40 h-40 animate-ping duration-1000" />
          )}
          <div
            className={`${styles.callDisc} w-36 h-36 rounded-full border flex items-center justify-center transition-colors duration-500 ${
              active ? styles.connected : styles.waiting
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

        <h1 className={`${styles.title} text-2xl font-bold tracking-tight transition-all duration-300`}>
          {headline}
        </h1>

        <p className={`${styles.lineId} text-sm font-mono mt-1 uppercase tracking-widest`}>
          Line ID: {roomId}
        </p>

        <p className={`${styles.description} text-sm max-w-xs mt-4 min-h-[40px] leading-relaxed`}>
          {description}
        </p>

        <div className={`${styles.timer} mt-6 text-xl font-semibold font-mono tracking-wider`}>
          {formatTime(time)}
        </div>

        {/* Krisp status */}
        <div className="mt-6 flex items-center justify-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium tracking-wide transition-all">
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
          className={`${styles.controlButton} w-16 h-16 rounded-full flex items-center justify-center border text-xs font-bold transition-all ${
            micOn
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20"
              : "bg-zinc-800 border-zinc-700 text-zinc-400"
          }`}
        >
          {micOn ? "Mute" : "Unmute"}
        </button>

        {/* The shell sees the disconnect and shows the "left the call" view. No redirect. */}
        <button
          onClick={() => room.disconnect()}
          className={`${styles.disconnect} w-16 h-16 rounded-full border text-white flex items-center justify-center text-xs font-bold hover:bg-rose-500 transition-all shadow-lg shadow-rose-950/40 hover:scale-105 active:scale-95`}
        >
          End
        </button>
      </div>
    </div>
  );
}