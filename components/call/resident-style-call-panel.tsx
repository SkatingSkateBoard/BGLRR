"use client";

import { useEffect, useState } from "react";
import {
  useLocalParticipant,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { useKrispNoiseFilter } from "@livekit/components-react/krisp";
import { Track } from "livekit-client";
import { Headset, Mic, MicOff, PhoneOff } from "lucide-react";
import { getEmergencyTheme } from "@/lib/emergency-theme";

import styles from "./resident-style-call-panel.module.css";

type Props = {
  roomId: string;
  role: "resident" | "responder";
  category?: string | null;
};

export default function ResidentStyleCallPanel({ roomId, role, category }: Props) {
  const room = useRoomContext();
  const theme = getEmergencyTheme(category);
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
    <div
      className={`${styles.page} relative flex min-h-full flex-col gap-4 px-4 py-4 text-center`}
      style={{ background: theme.light }}
    >
      {/* Big status card: category color = waiting/connected */}
      <div
        className={`${styles.hero} ${active ? styles.connected : styles.waiting} flex flex-1 flex-col items-center justify-center gap-4 px-5 py-8`}
        style={{ background: active ? theme.gradient : theme.waitingGradient }}
      >
        <div className={`${styles.callDisc} flex h-28 w-28 shrink-0 items-center justify-center rounded-full`}>
          <Headset className="h-14 w-14" aria-hidden="true" />
        </div>
        <h1 className={`${styles.title} text-3xl`} aria-live="polite">
          {headline}
        </h1>
        <p className={`${styles.description} max-w-xs text-base`}>{description}</p>
        <div className={`${styles.timer} font-mono text-5xl`}>{formatTime(time)}</div>
      </div>

      <div className="flex w-full gap-3">
        <button
          onClick={() => localParticipant.setMicrophoneEnabled(!micOn)}
          aria-pressed={!micOn}
          className={`${styles.controlButton} ${micOn ? "" : styles.mutedOn} flex flex-1 items-center justify-center gap-2 text-lg font-bold`}
        >
          {micOn ? <Mic className="h-6 w-6" aria-hidden="true" /> : <MicOff className="h-6 w-6" aria-hidden="true" />}
          {micOn ? "Mute" : "Unmute"}
        </button>
        <button
          onClick={() => room.disconnect()}
          className={`${styles.disconnect} flex flex-1 items-center justify-center gap-2 text-lg font-bold`}
        >
          <PhoneOff className="h-6 w-6" aria-hidden="true" />
          End call
        </button>
      </div>
    </div>
  );
}