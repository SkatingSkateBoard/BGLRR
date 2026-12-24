"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";
import { CHANNELS, channelForCategory, soundForChannel } from "@/lib/push/channels";

// Sound files are copied from android/app/src/main/res/raw into public/sounds.
const SOUND_DIR = "/sounds";

// The universal backup is whatever alarm_universal maps to, so it stays in sync with the responder app.
const UNIVERSAL_SOUND = soundForChannel("alarm_universal") ?? "fire_alarm";

// Every file the operator can hear: the five category alarms (the backup is already one of them).
const ALL_SOUNDS = Array.from(
  new Set(CHANNELS.flatMap((c) => (c.sound ? [c.sound] : []))),
);

/**
 * Web alarm for the operator dashboard. Browsers only allow audio after a user
 * gesture, and each <audio> element must be unlocked on its own, so the button
 * unlocks everything and every later click on the page re-unlocks it.
 * Pending incidents ring the matching category sound, falling back to the
 * universal alarm when the category is unknown.
 */
export function OperatorAlarm() {
  const [supabase] = React.useState(() => createClient());
  const [enabled, setEnabled] = React.useState(false);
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

  // Silent unlock: play, then pause. Skips anything already ringing so a click
  // never cuts an alarm short. The volume check stops it pausing an alarm that
  // started during the unlock.
  const unlockAll = React.useCallback(() => {
    for (const file of ALL_SOUNDS) {
      const el = audioFor(file);
      if (!el.paused) continue;
      el.volume = 0;
      el.play()
        .then(() => {
          if (el.volume === 0) {
            el.pause();
            el.currentTime = 0;
            el.volume = 1;
          }
        })
        .catch(() => {});
    }
  }, [audioFor]);

  const flashIndicator = React.useCallback(() => {
    setPulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse(false), 350);
  }, []);

  // Any click while the alarm is on re-unlocks audio and flashes the indicator.
  React.useEffect(() => {
    if (!enabled) return;
    const onPointer = () => {
      unlockAll();
      setBlocked(false);
      flashIndicator();
    };
    window.addEventListener("pointerdown", onPointer, true);
    return () => window.removeEventListener("pointerdown", onPointer, true);
  }, [enabled, unlockAll, flashIndicator]);

  // Listen for new pending incidents and ring the matching sound.
  React.useEffect(() => {
    if (!enabled) return;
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
        () => setBlocked(true),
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
  }, [enabled, supabase, audioFor]);

  // Stop everything when the dashboard unmounts.
  React.useEffect(() => {
    const map = audios.current;
    return () => {
      for (const el of map.values()) el.pause();
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    };
  }, []);

  const turnOn = () => {
    // Runs inside the click, so the browser allows audio.
    unlockAll();
    flashIndicator();
    setEnabled(true);
  };

  const turnOff = () => {
    setEnabled(false);
    setBlocked(false);
    seenPending.current = new Set();
    for (const el of audios.current.values()) {
      el.pause();
      el.currentTime = 0;
    }
  };

  return (
    <div className="px-4 py-3 border-t-2 border-gray-200 bg-white shrink-0">
      {enabled ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all duration-200 ${
                  pulse ? "bg-green-300 ring-4 ring-green-200" : "bg-green-500"
                }`}
              />
              <p className="text-[13px] font-medium text-green-700 truncate">
                Alarm is on
              </p>
            </div>
            <button
              type="button"
              onClick={turnOff}
              className="text-[12px] text-gray-500 hover:text-gray-800 hover:underline cursor-pointer"
            >
              Turn off
            </button>
          </div>
          {blocked && (
            <p className="mt-1 text-[11px] text-amber-600">
              Sound was blocked. Click anywhere on the page to resume.
            </p>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={turnOn}
          className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 cursor-pointer"
        >
          Turn alarm on
        </button>
      )}
    </div>
  );
}