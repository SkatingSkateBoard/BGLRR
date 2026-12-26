import ApkDownloadCard from "@/components/apk-download-card";
import Link from "next/link";

export default function DownloadPage() {
  return (
    <main className="min-h-dvh bg-gradient-to-b from-[rgba(35,35,184,0.90)] to-white flex flex-col items-center py-12">
      <h1 className="px-7 text-center text-2xl font-bold text-white">
        Rapid Response for Android
      </h1>
      <p className="mt-2 max-w-md px-7 text-center text-[14px] text-white/90">
        Install the app to get emergency alarms, even when the app is closed.
      </p>

      <div className="mt-6">
        <ApkDownloadCard placement="page" />
      </div>

      <Link href="/pwa/resident/login" className="mt-4 text-[14px] font-bold text-blue-900 underline">
        Back to login
      </Link>
    </main>
  );
}