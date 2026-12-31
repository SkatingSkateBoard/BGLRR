'use client';

import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';

type Mode = 'sound' | 'vibrate' | 'silent';

const STATE: Record<Mode, { badge: string; cls: string; subtitle: string; warn: boolean }> = {
  sound: {
    badge: 'Sound',
    cls: 'bg-emerald-50 text-emerald-700',
    subtitle: 'Alerts will sound. Tap to change.',
    warn: false,
  },
  vibrate: {
    badge: 'Vibrate',
    cls: 'bg-amber-50 text-amber-700',
    subtitle: 'Alert sounds are muted. Tap to turn sound on.',
    warn: true,
  },
  silent: {
    badge: 'Silent',
    cls: 'bg-red-50 text-red-600',
    subtitle: 'Alert sounds are muted. Tap to turn sound on.',
    warn: true,
  },
};

// Shows the phone's ringer state inside Settings → Alerts. Tapping opens the phone's sound
// settings, where the responder changes it. Renders nothing on the web.
export default function RingerSettingRow() {
  const [native, setNative] = useState(false);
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
    const isNative = Capacitor.isNativePlatform();
    setNative(isNative);
    if (!isNative) return;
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

  if (!native || mode === null) return null;

  const s = STATE[mode];

  return (
    <button
      type="button"
      onClick={() => AlarmChannels.openSoundSettings().catch(() => {})}
      className="flex w-full items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 text-left"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">Phone sound</span>
        <span className={`mt-0.5 block text-xs ${s.warn ? 'font-semibold text-red-700' : 'text-slate-500'}`}>
          {s.subtitle}
        </span>
      </span>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${s.cls}`}>{s.badge}</span>
    </button>
  );
}