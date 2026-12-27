'use client';

import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';
import { CHANNELS, ANNOUNCEMENT_CHANNEL, channelForCategory } from '@/lib/push/channels';

// The fallback channel for unknown categories. It is not shown here: responders pick from the
// specific alarms only.
const FALLBACK_CHANNEL_ID = channelForCategory(null);

// The category alarms. Each one plays its own sound file from public/sounds.
const ALARMS = CHANNELS.filter(
  (c) => c.id !== ANNOUNCEMENT_CHANNEL && c.id !== FALLBACK_CHANNEL_ID && c.sound
);

export default function AlarmSettings() {
  const native = Capacitor.isNativePlatform();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  // Stop any sound when this section goes away (for example, when the sheet closes).
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const play = (channelId: string, sound: string) => {
    // Tapping the sound that is playing stops it.
    if (playingId === channelId) {
      stop();
      return;
    }
    stop();
    const audio = new Audio(`/sounds/${sound}.mp3`);
    audio.onended = () => {
      audioRef.current = null;
      setPlayingId(null);
    };
    audio.onerror = () => {
      audioRef.current = null;
      setPlayingId(null);
    };
    audioRef.current = audio;
    setPlayingId(channelId);
    audio.play().catch(() => {
      audioRef.current = null;
      setPlayingId(null);
    });
  };

  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-4">
      <div>
        <p className="font-semibold text-gray-900">Alarm sounds</p>
        <p className="text-sm text-gray-600">Tap a sound to hear it. Tap it again to stop.</p>
      </div>

      <ul className="divide-y divide-gray-100">
        {ALARMS.map((c) => {
          const playing = playingId === c.id;
          return (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm font-medium text-gray-800">{c.name}</span>
              <button
                type="button"
                aria-pressed={playing}
                onClick={() => c.sound && play(c.id, c.sound)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${
                  playing ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-800'
                }`}
              >
                {playing ? 'Stop' : 'Play'}
              </button>
            </li>
          );
        })}
      </ul>

      {native && (
        <button
          type="button"
          onClick={() => AlarmChannels.openAppNotificationSettings()}
          className="w-full rounded-lg bg-[#111] py-2.5 text-sm font-bold text-white"
        >
          Alarm settings
        </button>
      )}
    </section>
  );
}