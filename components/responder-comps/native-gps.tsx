'use client';

import { useEffect } from 'react';
import { startNativeGps, stopNativeGps } from '@/lib/native-gps';

// Runs the background GPS while `active`. Responders pass whether they are on an incident
// (lead or backup), so GPS stops when they are not. The default (true) keeps the resident
// behaviour. Renders nothing; does nothing on the web.
//
// The watcher is not stopped when this component unmounts. The lead's voice call and team map
// are on other pages and still need it. Logout stops it explicitly.
export default function NativeGps({ active = true }: { active?: boolean }) {
  useEffect(() => {
    if (active) {
      startNativeGps().catch(() => {});
    } else {
      stopNativeGps().catch(() => {});
    }
  }, [active]);

  return null;
}