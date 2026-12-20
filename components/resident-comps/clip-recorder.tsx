"use client";

import { useEffect, useRef, useState } from "react";

// Length of the emergency clip, in seconds. Recording stops automatically at this point.
export const CLIP_SECONDS = 5;

type Phase = "idle" | "starting" | "ready" | "recording" | "blocked" | "nocamera" | "unsupported";

type ClipRecorderProps = {
  onCapture: (clip: File) => void;
  onCancel: () => void;
  onFallback: () => void;
};

const RING_RADIUS = 46;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function isRecordingSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== "undefined"
  );
}

// Picks the first format this browser can record. iPhones record MP4, Android Chrome usually records WebM.
function pickMimeType(): string | undefined {
  const options = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"];
  return options.find((type) => MediaRecorder.isTypeSupported(type));
}

export function ClipRecorder({ onCapture, onCancel, onFallback }: ClipRecorderProps) {
  const [phase, setPhase] = useState<Phase>(() => (isRecordingSupported() ? "idle" : "unsupported"));
  const [elapsed, setElapsed] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickRef = useRef<number | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const unmountedRef = useRef(false);
  const onCaptureRef = useRef(onCapture);
  onCaptureRef.current = onCapture;

  const clearTimers = () => {
    if (tickRef.current !== null) window.clearInterval(tickRef.current);
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    tickRef.current = null;
    stopTimerRef.current = null;
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  // Runs from a tap, so the browser can show its camera and microphone prompt.
  const startCamera = async () => {
    setPhase("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: true,
      });
      if (unmountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setPhase("ready");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setPhase("blocked");
      else if (name === "NotFoundError" || name === "OverconstrainedError") setPhase("nocamera");
      else setPhase("unsupported");
    }
  };

  const startRecording = () => {
    const stream = streamRef.current;
    if (!stream || phase !== "ready") return;

    const mimeType = pickMimeType();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    chunksRef.current = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };

    recorder.onstop = () => {
      clearTimers();
      const type = (recorder.mimeType || mimeType || "video/webm").split(";")[0];
      const blob = new Blob(chunksRef.current, { type });
      const ext = type.includes("mp4") ? "mp4" : "webm";
      const clip = new File([blob], `clip-${Date.now()}.${ext}`, { type });
      stopTracks();
      recorderRef.current = null;
      if (!unmountedRef.current) onCaptureRef.current(clip);
    };

    recorderRef.current = recorder;
    setElapsed(0);
    setPhase("recording");

    const startedAt = performance.now();
    tickRef.current = window.setInterval(() => {
      setElapsed(Math.min((performance.now() - startedAt) / 1000, CLIP_SECONDS));
    }, 50);
    stopTimerRef.current = window.setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, CLIP_SECONDS * 1000);

    recorder.start();
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearTimers();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = null; // don't hand back a clip after closing
        recorder.stop();
      }
      recorderRef.current = null;
      stopTracks();
    };
  }, []);

  const recording = phase === "recording";
  const showVideo = phase === "ready" || recording;
  const progress = elapsed / CLIP_SECONDS;

  return (
    <div className="fixed inset-0 z-[70] flex justify-center bg-black text-white">
      <div className="relative flex h-dvh w-full max-w-105 flex-col overflow-hidden">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`absolute inset-0 h-full w-full object-cover transition-opacity ${showVideo ? "opacity-100" : "opacity-0"}`}
        />

        {/* Top bar */}
        <div className="relative z-10 flex items-center justify-between px-5 pt-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={recording}
            className="rounded-full bg-black/50 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            Kanselahin
          </button>
          {recording && (
            <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-bold tabular-nums">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
              REC {elapsed.toFixed(1)} / {CLIP_SECONDS}.0
            </span>
          )}
        </div>

        {/* Status card for every phase without a live preview */}
        {!showVideo && (
          <div className="relative z-10 flex flex-1 items-center justify-center px-6">
            <div className="w-full max-w-sm space-y-5 rounded-3xl bg-white p-6 text-center text-zinc-900 shadow-xl">
              {phase === "idle" && (
                <>
                  <h2 className="text-[1.25rem] font-extrabold tracking-tight">Video ng emergency</h2>
                  <p className="text-sm text-zinc-500">
                    Hanggang {CLIP_SECONDS} segundo ang video. Kailangan ng camera at mikropono.
                  </p>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="w-full rounded-[18px] bg-[#111] py-4 font-extrabold text-white shadow-lg transition active:scale-[0.98]"
                  >
                    Buksan ang camera
                  </button>
                </>
              )}

              {phase === "starting" && (
                <p className="text-sm font-semibold text-zinc-500">Binubuksan ang camera...</p>
              )}

              {phase === "blocked" && (
                <>
                  <h2 className="text-[1.25rem] font-extrabold tracking-tight">Kailangan ang camera</h2>
                  <p className="text-sm leading-relaxed text-zinc-600">
                    Naka-block ang camera o mikropono. Buksan ang settings ng browser o app, i-allow ang
                    Camera at Microphone para dito, tapos balikan ang page.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="rounded-[18px] border border-zinc-300 py-3 font-bold text-zinc-800"
                    >
                      Subukan ulit
                    </button>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="rounded-[18px] bg-[#111] py-3 font-bold text-white"
                    >
                      I-refresh
                    </button>
                  </div>
                </>
              )}

              {phase === "nocamera" && (
                <>
                  <h2 className="text-[1.25rem] font-extrabold tracking-tight">Walang nakitang camera</h2>
                  <p className="text-sm leading-relaxed text-zinc-600">
                    Hindi makita ang camera o mikropono ng device na ito.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={startCamera}
                      className="rounded-[18px] border border-zinc-300 py-3 font-bold text-zinc-800"
                    >
                      Subukan ulit
                    </button>
                    <button
                      type="button"
                      onClick={onFallback}
                      className="rounded-[18px] bg-[#111] py-3 font-bold text-white"
                    >
                      Gamitin ang phone
                    </button>
                  </div>
                </>
              )}

              {phase === "unsupported" && (
                <>
                  <h2 className="text-[1.25rem] font-extrabold tracking-tight">Hindi kayang mag-record dito</h2>
                  <p className="text-sm leading-relaxed text-zinc-600">
                    Gamitin ang camera ng phone para kumuha ng video.
                  </p>
                  <button
                    type="button"
                    onClick={onFallback}
                    className="w-full rounded-[18px] bg-[#111] py-4 font-extrabold text-white shadow-lg transition active:scale-[0.98]"
                  >
                    Gamitin ang camera ng phone
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Record controls */}
        {showVideo && (
          <div className="relative z-10 mt-auto flex flex-col items-center gap-4 pb-10">
            <p className="text-sm font-semibold text-white/90 drop-shadow">
              {recording ? "Nagre-record..." : `I-tap para mag-record ng ${CLIP_SECONDS} segundo`}
            </p>
            <button
              type="button"
              onClick={startRecording}
              disabled={recording}
              aria-label={`Mag-record ng ${CLIP_SECONDS} segundo`}
              className="relative grid h-24 w-24 place-items-center rounded-full border-4 border-white/80 transition active:scale-95 disabled:opacity-90"
            >
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={RING_LENGTH}
                  strokeDashoffset={RING_LENGTH * (1 - progress)}
                />
              </svg>
              <span
                className={`block bg-red-600 transition-all duration-150 ${
                  recording ? "h-8 w-8 rounded-md" : "h-16 w-16 rounded-full"
                }`}
              />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}