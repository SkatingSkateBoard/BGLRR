'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { QRCodeSVG } from 'qrcode.react';
import { createClient } from '@/utils/supabase/client';

type Release = {
  version_code: number;
  version_name: string;
  apk_path: string;
  notes: string | null;
};

const NOTE = {
  resident: 'Get emergency alerts and share your location when you report an incident.',
  responder:
    "Get emergency alarms while on duty. Keep location on, and don't swipe the app away from recent apps.",
};

export default function ApkDownloadCard({
  placement,
  role = 'resident',
}: {
  placement: 'login' | 'page';
  role?: 'resident' | 'responder';
}) {
  const [release, setRelease] = useState<Release | null>(null);
  const [url, setUrl] = useState('');
  const [native, setNative] = useState(false);
  const [android, setAndroid] = useState(false);
  const [installedCode, setInstalledCode] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();
    setNative(isNative);
    setAndroid(/Android/i.test(navigator.userAgent));

    const supabase = createClient();
    (async () => {
      const { data } = await supabase
        .from('app_releases')
        .select('version_code, version_name, apk_path, notes')
        .order('version_code', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        const { data: pub } = supabase.storage.from('apk').getPublicUrl(data.apk_path);
        setRelease(data as Release);
        setUrl(pub.publicUrl);
      }

      if (isNative) {
        // The build number of the APK that is actually installed on this phone.
        const info = await App.getInfo().catch(() => null);
        setInstalledCode(info ? Number(info.build) : null);
      }

      setReady(true);
    })();
  }, []);

  if (!ready || !release || !url) return null;

  if (placement === 'login') {
    // Inside the installed app: a banner only when a newer build exists.
    if (native) {
      if (installedCode === null || installedCode >= release.version_code) return null;

      return (
        <div className="mt-5 rounded-2xl bg-white p-4 text-center shadow-md">
          <p className="font-bold text-black">Version {release.version_name} is available</p>
          {release.notes && <p className="mt-1 text-[13px] text-slate-600">{release.notes}</p>}
          <a
            href={url}
            target="_system"
            className="mt-3 inline-block w-full rounded-[3vw] md:rounded-xl bg-[rgb(237,41,44)] hover:bg-red-700 py-3 text-[16px] font-bold text-white"
          >
            Download update
          </a>
        </div>
      );
    }

    // Browser: a small link, for Android phones only.
    if (!android) return null;

    return (
      <div className="mt-5 text-center">
        <Link
          href="/download"
          className="text-[14px] font-bold text-blue-900 underline hover:text-blue-950"
        >
          Download the Android app
        </Link>
        <p className="mt-1 text-[12px] text-black">{NOTE[role]}</p>
      </div>
    );
  }

  // placement === 'page': the full download card, in the browser only.
  if (native) return null;

  return (
    <section className="w-screen md:w-115 px-7 pb-8">
      <div className="rounded-2xl bg-white p-5 text-center shadow-md">
        <p className="text-xs font-bold uppercase tracking-wider text-[rgb(32,32,162)]">
          Android app
        </p>
        <p className="mt-1 text-[16px] font-bold text-black">
          Version {release.version_name}
        </p>
        {release.notes && <p className="mt-1 text-[13px] text-slate-600">{release.notes}</p>}

        <a
          href={url}
          className="mt-4 inline-block w-full rounded-[3vw] md:rounded-xl bg-[rgb(32,32,162)] hover:bg-blue-800 py-3 text-[16px] font-bold text-white"
        >
          Download APK
        </a>

        <div className="mt-4 flex justify-center">
          <QRCodeSVG value={url} size={120} />
        </div>
        <p className="mt-2 text-[13px] text-slate-600">Or scan with your phone's camera.</p>
      </div>
    </section>
  );
}