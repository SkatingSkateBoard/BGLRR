'use client';

import { useEffect } from 'react';
import { startNativeGps } from '@/lib/native-gps';

// Starts the background GPS on Android. Renders nothing; does nothing on the web.
export default function NativeGps() {
  useEffect(() => {
    startNativeGps();
  }, []);
  return null;
}