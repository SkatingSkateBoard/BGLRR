'use client';

import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';

type Mode = 'sound' | 'vibrate' | 'silent';

// Warns the responder when the phone is on vibrate or silent, because notification sounds are
// muted then. Renders nothing on the web, where the ringer switch can't be read.
export default function RingerWarning() {
  const [mode, setMode] = useState<Mode | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { mode } = await AlarmChannels.getRingerMode();
      setMode(mode);
    } catch {
      setMode(null);
    }
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    refresh();
    // Re-check when the responder comes back to the app, for example after changing the ringer.
    const onReturn = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [refresh]);

  if (mode === null || mode === 'sound') return null;

  const label = mode === 'silent' ? 'silent' : 'vibrate';

  return (
    <div role="alert" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-bold">Your phone is on {label}</p>
      <p className="mt-1 leading-relaxed">
        Emergency alert sounds are muted on {label}. Turn the ringer to Sound so you hear alerts.
      </p>
      <button
        type="button"
        onClick={() => AlarmChannels.openSoundSettings().catch(() => {})}
        className="mt-3 w-full rounded-xl bg-amber-600 py-2.5 font-bold text-white"
      >
        Open sound settings
      </button>
    </div>
  );
}