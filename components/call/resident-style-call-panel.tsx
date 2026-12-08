"use client";

import { useEffect, useState } from "react";
import {
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { Track } from "livekit-client";
import { PhoneOff } from "lucide-react";

import styles from "./resident-style-call-panel.module.css";

type Props = {
  roomId: string;
  role: "resident" | "responder";
};

export default function ResidentStyleCallPanel({ roomId, role }: Props) {
  const room = useRoomContext();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const [time, setTime] = useState(0);

  const micTrack = localParticipant?.getTrackPublication(Track.Source.Microphone);
  const { isNoiseFilterEnabled, setNoiseFilterEnabled, isNoiseFilterPending } =
    useKrispNoiseFilter();

  useEffect(() => {
    if (micTrack && !isNoiseFilterEnabled && !isNoiseFilterPending) {
      setNoiseFilterEnabled(true).catch((error) => {
        console.warn("Krisp failed to load:", error);
      });
    }
  }, [micTrack, isNoiseFilterEnabled, isNoiseFilterPending, setNoiseFilterEnabled]);

  useEffect(() => {
    const timer = setInterval(() => setTime((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const residentIn = participants.some((participant) =>
    participant.identity?.startsWith("Resident-")
  );
  const responderIn = participants.some((participant) =>
    participant.identity?.startsWith("Responder-")
  );
  const operatorIn = participants.some((participant) =>
    participant.identity?.startsWith("Operator-")
  );

  const active =
    role === "resident" ? responderIn || operatorIn : residentIn || operatorIn;

  const headline =
    role === "resident"
      ? responderIn
        ? "Responder Connected"
        : operatorIn
        ? "Connected to Operator"
        : "Emergency Dispatched"
      : residentIn
      ? "Resident Connected"
      : operatorIn
      ? "Connected to Operator"
      : "Emergency Active";

  const description =
    role === "resident"
      ? responderIn
        ? "A responder has joined. Please stay on the line."
        : operatorIn
        ? "An operator is online. Please speak clearly into your device."
        : "Line open. Waiting for a responder. Do not hang up."
      : residentIn
      ? "The resident has joined. Please stay on the line."
      : operatorIn
      ? "An operator is online. Please speak clearly into your device."
      : "Line open. Waiting for the resident.";

  const micOn = localParticipant.isMicrophoneEnabled;

  return (
    <div className={`${styles.page} flex min-h-full flex-col items-center px-6 py-10 text-center`}>
      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="relative mb-8 flex items-center justify-center">
          {active && (
            <div className="absolute inset-0 h-40 w-40 animate-ping rounded-full bg-emerald-500/10" />
          )}
          <div
            className={`${styles.callDisc} flex h-36 w-36 items-center justify-center rounded-full border transition-colors duration-500 ${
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
              className={active ? "text-emerald-400" : "animate-pulse text-amber-400"}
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
        <p className={`${styles.lineId} mt-1 font-mono text-sm uppercase tracking-widest`}>
          Line ID: {roomId}
        </p>
        <p className={`${styles.description} mt-4 min-h-10 max-w-xs text-sm leading-relaxed`}>
          {description}
        </p>
        <div className={`${styles.timer} mt-6 font-mono text-xl font-semibold tracking-wider`}>
          {formatTime(time)}
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium tracking-wide">
          {isNoiseFilterEnabled ? (
            <>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              <span className="font-mono uppercase text-emerald-400">Krisp Processing Active</span>
            </>
          ) : isNoiseFilterPending ? (
            <>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
              <span className="font-mono uppercase text-amber-400">Initializing Krisp...</span>
            </>
          ) : (
            <>
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
              <span className="font-mono uppercase text-zinc-500">Krisp Offline</span>
            </>
          )}
        </div>
      </div>

      <div className="mt-10 flex w-full items-center justify-center gap-10">
        <button
          onClick={() => localParticipant.setMicrophoneEnabled(!micOn)}
          aria-pressed={!micOn}
          className={`${styles.controlButton} flex h-16 w-16 items-center justify-center rounded-full border text-xs font-bold transition-all ${
            micOn
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
              : "border-zinc-700 bg-zinc-800 text-zinc-400"
          }`}
        >
          {micOn ? "Mute" : "Unmute"}
        </button>
        <button
          onClick={() => room.disconnect()}
          aria-label="End call"
          className={`${styles.disconnect} flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-full border text-xs font-bold text-white transition-all hover:scale-105 active:scale-95`}
        >
          <PhoneOff className="h-5 w-5" aria-hidden="true" />
          <span>End</span>
        </button>
      </div>
    </div>
  );
}
