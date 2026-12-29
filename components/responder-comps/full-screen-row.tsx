'use client';

import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AlarmChannels } from '@/lib/native-alarm-channels';

type RowState = 'checking' | 'allowed' | 'not-allowed' | 'check';

const BADGE: Record<RowState, { label: string; cls: string }> = {
  checking: { label: 'Checking', cls: 'bg-slate-100 text-slate-500' },
  allowed: { label: 'Allowed', cls: 'bg-emerald-50 text-emerald-700' },
  'not-allowed': { label: 'Not allowed', cls: 'bg-red-50 text-red-600' },
  check: { label: 'Check', cls: 'bg-amber-50 text-amber-700' },
};

export default function FullScreenAlertRow() {
  const [native, setNative] = useState(false);
  const [state, setState] = useState<RowState>('checking');

  const refresh = useCallback(async () => {
    try {
      const { allowed } = await AlarmChannels.canUseFullScreen();
      setState(allowed ? 'allowed' : 'not-allowed');
    } catch {
      setState('check');
    }
  }, []);

  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();
    setNative(isNative);
    if (!isNative) return;

    refresh();
    // Re-check when the phone comes back from the system settings screen.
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

  if (!native) return null;

  const open = async () => {
    try {
      await AlarmChannels.openFullScreenSettings();
    } catch {
      setState('check');
    }
  };

  const badge = BADGE[state];

  return (
    <button
      type="button"
      onClick={open}
      className="flex w-full items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 text-left"
    >
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">Full-screen alerts</span>
        <span className="mt-0.5 block text-xs text-slate-500">
          Lets an emergency alert cover the screen when the app is closed.
        </span>
      </span>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${badge.cls}`}>{badge.label}</span>
    </button>
  );
}