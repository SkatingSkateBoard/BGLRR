"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isResidentVerified } from "@/app/actions/auth";
import { getActiveEmergencyCall } from "@/app/actions/resident";
import ReportingDashboard from "@/components/resident-comps/reporting-page";
import { ResidentPushBanner } from "@/components/resident-comps/resident-push-banner";
import { isPreviewRequest, usePreviewMode } from "@/lib/usePreviewMode";

type VerificationStatus = "verified" | "pending" | "rejected" | null;

export default function ReportingPage() {
  const previewMode = usePreviewMode();

  if (previewMode) {
    return (
      <>
        <ResidentPushBanner />
        <ReportingDashboard />
      </>
    );
  }

  return <AuthenticatedResidentReportingPage />;
}

function AuthenticatedResidentReportingPage() {
  const router = useRouter();

  const [isVerified, setIsVerified] = useState<VerificationStatus>(null);
  // Stays true until we know there's no active emergency, so the dashboard never flashes.
  const [checkingActive, setCheckingActive] = useState(true);
  const [isLocationBlocked, setIsLocationBlocked] = useState(false);
  const [isInstalledApp, setIsInstalledApp] = useState(false);

  // 1. Verification
  useEffect(() => {
    if (isPreviewRequest()) return;

    const checkVerification = async () => {
      const result = await isResidentVerified();
      if (result.success && result.status === "pending") {
        router.push("/pwa/resident/unverified");
      } else if (result.success && result.status === "rejected") {
        router.push("/pwa/resident/rejected");
      } else if (!result.success) {
        router.push("/pwa/resident/login");
      }
      setIsVerified(result.status);
    };
    checkVerification();
  }, [router]);

  // 2. An unresolved emergency goes straight to the call page.
  // replace() keeps Back from returning here during an active emergency.
  useEffect(() => {
    if (isVerified !== "verified") return;

    let cancelled = false;

    getActiveEmergencyCall().then((active) => {
      if (cancelled) return;
      if (active) {
        router.replace(`/pwa/resident/call/${active.roomId}`);
      } else {
        setCheckingActive(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isVerified, router]);

  // 3. Location check, only for residents who can report. Active calls skip it.
  useEffect(() => {
    if (isVerified !== "verified" || checkingActive) return;

    const installed =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalledApp(installed);

    if (!navigator.geolocation) {
      setIsLocationBlocked(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => setIsLocationBlocked(false),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) setIsLocationBlocked(true);
      },
      { enableHighAccuracy: true }
    );

    if (navigator.permissions) {
      navigator.permissions.query({ name: "geolocation" }).then((status) => {
        status.onchange = () => setIsLocationBlocked(status.state === "denied");
      });
    }
  }, [isVerified, checkingActive]);

  if (isVerified !== "verified" || checkingActive) return null;

  if (isLocationBlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-2xl shadow-sm p-6 text-center space-y-5">
          <div className="mx-auto w-14 h-14 rounded-full bg-red-100 flex items-center justify-center text-red-600">
            <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-gray-900">Location Access Needed</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              {"You can't report an emergency right now because location permissions are turned off. Responders need your GPS location to send help immediately."}
            </p>
          </div>
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 text-left space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">How to turn it back on:</p>
            {isInstalledApp ? (
              <ol className="text-sm text-gray-700 space-y-2 list-decimal list-inside">
                <li>{"Press and hold the "}<strong>BGLRR</strong>{" app icon on your home screen and tap "}<strong>App info</strong>{" (or open your phone's "}<strong>{"Settings > Apps"}</strong>{" and find "}<strong>BGLRR</strong>{")."}</li>
                <li>{"Open "}<strong>{"Permissions > Location"}</strong>{" (or "}<strong>Site settings</strong>{")."}</li>
                <li>{"Set "}<strong>Location</strong>{" to "}<strong>Allow</strong>{"."}</li>
              </ol>
            ) : (
              <ol className="text-sm text-gray-700 space-y-2 list-decimal list-inside">
                <li>{"Tap the "}<strong>:</strong> icon {" above to the website address at the top of your screen."}</li>
                <li>{"Select "}<strong>Site Controls</strong> then <strong>Permissions</strong>{"."}</li>
                <li>{"Change "}<strong>Location</strong>{" to "}<strong>Allowed</strong>{"."}</li>
              </ol>
            )}
          </div>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-2.5 px-4 bg-gray-900 text-white text-sm font-medium rounded-xl hover:bg-gray-800 transition"
          >
            {"I've Enabled Location — Refresh"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <ResidentPushBanner />
      <ReportingDashboard />
    </>
  );
}