'use client';

import { useEffect, useState } from 'react';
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

export default function ApkDownloadCard() {
  const [release, setRelease] = useState<Release | null>(null);
  const [url, setUrl] = useState('');
  const [native, setNative] = useState(false);
  const [installedCode, setInstalledCode] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const isNative = Capacitor.isNativePlatform();
    setNative(isNative);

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

  // Inside the app: show only when this install is older than the latest release.
  if (native) {
    if (installedCode === null || installedCode >= release.version_code) return null;

    return (
      <section className="mt-6 rounded-[3vw] md:rounded-xl bg-white/90 p-4 text-center shadow-md/20">
        <p className="font-bold text-black">A new version ({release.version_name}) is available</p>
        {release.notes && <p className="mt-1 text-[14px] text-black">{release.notes}</p>}
        <a
          href={url}
          target="_system"
          className="shadow-md/20 mt-3 inline-block bg-[rgb(237,41,44)] hover:bg-red-700 text-[16px] text-white font-bold py-2 px-4 rounded-[3vw] md:rounded-xl"
        >
          Download update
        </a>
      </section>
    );
  }

  // Browser: the download card with a QR code.
  return (
    <section className="mt-6 rounded-[3vw] md:rounded-xl border border-white bg-white/20 p-4 text-center text-white">
      <p className="text-[14px] font-bold">Android app</p>
      <p className="mt-1 text-[14px]">
        Version {release.version_name} (build {release.version_code})
      </p>
      {release.notes && <p className="mt-1 text-[14px] text-white/90">{release.notes}</p>}

      <a
        href={url}
        className="shadow-md/20 mt-3 inline-block bg-white hover:bg-blue-50 text-[rgb(32,32,162)] text-[16px] font-bold py-2 px-4 rounded-[3vw] md:rounded-xl"
      >
        Download APK
      </a>

      <div className="mt-4 flex justify-center">
        <div className="rounded-xl bg-white p-2">
          <QRCodeSVG value={url} size={140} />
        </div>
      </div>
      <p className="mt-2 text-[14px] text-white/90">Scan with your phone's camera to download.</p>
    </section>
  );
}