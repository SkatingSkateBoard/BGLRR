'use client';

// components/responder/ios-location-notice.tsx
// iPhone responders: alerts only arrive once the app is on the Home Screen, and
// location only updates while the app is open. Renders nothing on other devices.

import { useEffect, useState } from 'react';

type Mode = 'hidden' | 'add-to-home' | 'keep-open';

export default function IosLocationNotice() {
  const [mode, setMode] = useState<Mode>('hidden');

  useEffect(() => {
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
    if (!isIos) return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;

    setMode(standalone ? 'keep-open' : 'add-to-home');
  }, []);

  if (mode === 'hidden') return null;

  return (
    <div
      role="note"
      className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-xs leading-relaxed text-amber-900"
    >
      {mode === 'add-to-home' ? (
        <>
          <p className="font-bold">iPhone: add this app to your Home Screen.</p>
          <p>Tap Share, then Add to Home Screen. Alerts only arrive once it is installed.</p>
        </>
      ) : (
        <>
          <p className="font-bold">iPhone: keep the app open during an incident.</p>
          <p>Your location is only shared while the app is open on screen. Locked or closed, it stops.</p>
        </>
      )}
    </div>
  );
}