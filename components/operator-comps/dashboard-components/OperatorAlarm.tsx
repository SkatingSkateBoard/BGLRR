"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";
import { CHANNELS, channelForCategory, soundForChannel } from "@/lib/push/channels";

// Sound files are copied from android/app/src/main/res/raw into public/sounds.
const SOUND_DIR = "/sounds";
const STORAGE_KEY = "bglrr-operator-alarm";

// The universal backup is whatever alarm_universal maps to, so it stays in sync with the responder app.
const UNIVERSAL_SOUND = soundForChannel(channelForCategory()) ?? "fire_alarm";

// Every file the operator can hear.
const ALL_SOUNDS = Array.from(new Set(CHANNELS.flatMap((c) => (c.sound ? [c.sound] : []))));

/**
 * Web alarm for the operator dashboard.
 *
 * Browsers only let audio play after a click on the page. So the alarm counts as
 * "on" only after a click that the browser accepted. If the browser refuses,
 * the screen says so and the next click tries again.
 */
export function OperatorAlarm() {
  const [supabase] = React.useState(() => createClient());

  // wanted: the operator turned the alarm on (saved in this browser).
  // armed: the browser accepted audio, so alarms will sound.
  // blocked: the browser refused audio, most recently.
  // Defaults to wanted, so the first click, tap or key press anywhere turns the alarm on.
  const [wanted, setWanted] = React.useState(true);
  const [armed, setArmed] = React.useState(false);
  const [blocked, setBlocked] = React.useState(false);
  const [pulse, setPulse] = React.useState(false);

  const audios = React.useRef(new Map<string, HTMLAudioElement>());
  const seenPending = React.useRef(new Set<number>());
  const pulseTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const audioFor = React.useCallback((file: string) => {
    let el = audios.current.get(file);
    if (!el) {
      el = new Audio(`${SOUND_DIR}/${file}.mp3`);
      el.preload = "auto";
      audios.current.set(file, el);
    }
    return el;
  }, []);

  // Plays each sound silently for a moment. Resolves true only if the browser allowed audio.
  const unlockAll = React.useCallback(async (): Promise<boolean> => {
    let ok = false;
    for (const file of ALL_SOUNDS) {
      const el = audioFor(file);
      // Already playing means audio is allowed. Leave a real alarm alone.
      if (!el.paused) {
        ok = true;
        continue;
      }
      el.volume = 0;
      try {
        await el.play();
        el.pause();
        el.currentTime = 0;
        ok = true;
      } catch {
        // Refused: try the next file, which may also be refused.
      }
      el.volume = 1;
    }
    return ok;
  }, [audioFor]);

  const flashIndicator = React.useCallback(() => {
    setPulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse(false), 350);
  }, []);

  // Restore the saved choice after a reload.
  React.useEffect(() => {
    try {
      // Only an explicit "Turn off" is remembered as off.
      if (window.localStorage.getItem(STORAGE_KEY) === "off") setWanted(false);
    } catch {
      /* storage can be blocked; the button still works */
    }
  }, []);

  // Must run inside a click so the browser allows audio.
  const arm = React.useCallback(async () => {
    flashIndicator();
    const ok = await unlockAll();
    setWanted(true);
    setArmed(ok);
    setBlocked(!ok);
    try {
      window.localStorage.setItem(STORAGE_KEY, "on");
    } catch {
      /* ignore */
    }
  }, [unlockAll, flashIndicator]);

  // Wanted but not armed yet, or the browser refused: the next click, tap or key press anywhere arms it.
  React.useEffect(() => {
    if (!wanted || armed) return;
    const onGesture = () => {
      void arm();
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, [wanted, armed, arm]);

  // Once armed, a click re-allows audio if the browser had dropped it.
  React.useEffect(() => {
    if (!armed) return;
    const onPointer = async () => {
      const ok = await unlockAll();
      setBlocked(!ok);
      if (ok) flashIndicator();
    };
    window.addEventListener("pointerdown", onPointer, true);
    return () => window.removeEventListener("pointerdown", onPointer, true);
  }, [armed, unlockAll, flashIndicator]);

  // Listen for new pending incidents and ring the matching sound. Runs whenever the alarm is wanted.
  React.useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const ring = (category: string | null) => {
      const file = soundForChannel(channelForCategory(category)) ?? UNIVERSAL_SOUND;

      // One alarm at a time.
      for (const el of audios.current.values()) {
        if (!el.paused) {
          el.pause();
          el.currentTime = 0;
        }
      }

      const el = audioFor(file);
      el.volume = 1;
      el.currentTime = 0;
      el.play().then(
        () => setBlocked(false),
        () => {
          // The browser refused. Say so; the next click re-arms.
          setArmed(false);
          setBlocked(true);
        },
      );
    };

    const handle = (payload: { new?: Record<string, unknown> }) => {
      const row = payload.new ?? {};
      const id = row.id as number | undefined;
      if (row.status !== "pending" || id == null) return;
      if (seenPending.current.has(id)) return;
      seenPending.current.add(id);
      ring((row.category as string | null) ?? null);
    };

    (async () => {
      // Record incidents that are already pending so they don't ring on load.
      const { data } = await supabase
        .from("tbl_emergency_req")
        .select("id")
        .eq("status", "pending");
      if (cancelled) return;
      seenPending.current = new Set((data ?? []).map((r) => r.id as number));

      channel = supabase
        .channel("operator-alarm")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "tbl_emergency_req" },
          handle,
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "tbl_emergency_req" },
          handle,
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [wanted, supabase, audioFor]);

  // Stop everything when the dashboard unmounts.
  React.useEffect(() => {
    const map = audios.current;
    return () => {
      for (const el of map.values()) el.pause();
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    };
  }, []);

  const turnOff = () => {
    setArmed(false);
    setWanted(false);
    setBlocked(false);
    try {
      window.localStorage.setItem(STORAGE_KEY, "off");
    } catch {
      /* ignore */
    }
    seenPending.current = new Set();
    for (const el of audios.current.values()) {
      el.pause();
      el.currentTime = 0;
    }
  };

  const isOn = armed && !blocked;

  return (
    <div className="px-4 py-3 border-t-2 border-gray-200 bg-white shrink-0">
      {isOn ? (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-200 ${
                pulse ? "bg-green-300 ring-4 ring-green-200" : "bg-green-500"
              }`}
            />
            <p className="text-[13px] font-medium text-green-700">Alarm on</p>
          </div>
          <button
            type="button"
            onClick={turnOff}
            className="text-[12px] text-gray-500 hover:text-gray-800 hover:underline cursor-pointer"
          >
            Turn off
          </button>
        </div>
      ) : wanted ? (
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
            <p className="text-[13px] font-medium text-amber-700">
              {blocked ? "Sound is blocked" : "Alarm is off"}
            </p>
          </div>
          <p className="mt-1 text-[12px] text-amber-700">
            {blocked ? "Click anywhere on this page to turn it back on." : "Click anywhere on this page to turn it on."}
          </p>
          <button
            type="button"
            onClick={turnOff}
            className="mt-2 text-[12px] text-gray-500 hover:text-gray-800 hover:underline cursor-pointer"
          >
            Turn off
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void arm()}
          className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 cursor-pointer"
        >
          Turn alarm on
        </button>
      )}
    </div>
  );
}