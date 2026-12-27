"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { createEmergencyRequest, attachEmergencyClip } from "@/app/actions/resident";
import { logout } from "@/app/actions/auth";
import { createClient } from "@/utils/supabase/client";
import type { LatLng, FlyTarget } from "./report-map";
import { searchPlaces, type GeoResult } from "@/lib/geocode";
import { ClipRecorder } from "./clip-recorder";
import { getDeviceToken } from "@/lib/native-push-token";
import { ENFORCE_BARANGAY_BOUNDARY, isInsideBarangay } from "@/lib/barangay";

const ReportMap = dynamic(() => import("./report-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-zinc-100 text-xs text-zinc-500">
      Naglo-load ng mapa…
    </div>
  ),
});

// Fallback map center if GPS isn't available. Approximate center of Greater Lagro, Quezon City.
const DEFAULT_CENTER: LatLng = { lat: 14.727, lng: 121.055 };

// Used only when the phone's own camera app is the fallback: its clip is checked after recording.
const MAX_CLIP_SECONDS = 5;
const CLIP_TOLERANCE = 0.5;

// TEMPORARY: skip the camera clip step entirely. Set to false to bring the recorder back.
const SKIP_CLIP = true;

type Step = "clip" | "notes" | "where" | "map";

export interface EmergencyCategory {
  id: string;
  tone: "fire" | "disaster" | "crime" | "medical" | "missing" | "blotter";
  label: React.ReactNode;
  icon: (cutColorClass: string) => React.ReactNode;
}

const toneStyles: Record<
  EmergencyCategory["tone"],
  {
    border: string;
    bgGradient: string;
    shadowNormal: string;
    shadowPressed: string;
    discGradient: string;
    discShadow: string;
    cutClass: string;
  }
> = {
  fire: {
    border: "border-[#b02a2a]",
    bgGradient: "from-[#f26a6a] via-[#d33a3a] to-[#b52626]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(210,50,50,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(210,50,50,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(255,120,120,0.4),rgba(120,10,10,0.5))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "fill-[#d33a3a] stroke-[#d33a3a]",
  },
  disaster: {
    border: "border-[#cf6a0c]",
    bgGradient: "from-[#ffa24a] via-[#ef7f17] to-[#d46505]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(237,129,24,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(237,129,24,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(255,190,100,0.4),rgba(150,60,0,0.5))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "stroke-[#ef7f17] fill-none",
  },
  crime: {
    border: "border-[#2c47ba]",
    bgGradient: "from-[#5a7cf0] via-[#3558d6] to-[#2540b4]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(53,88,214,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(53,88,214,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(120,150,255,0.45),rgba(20,40,130,0.5))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "fill-[#2d4bc4] stroke-[#2d4bc4]",
  },
  medical: {
    border: "border-[#0f8f76]",
    bgGradient: "from-[#25c0a2] via-[#14a186] to-[#0d8369]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(20,161,134,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(20,161,134,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(80,220,190,0.35),rgba(0,90,70,0.45))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "fill-[#14a186]",
  },
  missing: {
    border: "border-[#7f45a8]",
    bgGradient: "from-[#b574da] via-[#9650c0] to-[#7a39a4]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(150,80,192,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(150,80,192,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(210,150,255,0.4),rgba(70,20,110,0.5))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "stroke-[#8c48b8] fill-none",
  },
  blotter: {
    border: "border-[#c78b0c]",
    bgGradient: "from-[#f6b73a] via-[#dd9a14] to-[#bd7f06]",
    shadowNormal: "shadow-[0_16px_24px_-8px_rgba(221,154,20,0.55),0_2px_3px_rgba(0,0,0,0.12),inset_0_1.5px_0_rgba(255,255,255,0.55),inset_0_-3px_6px_rgba(0,0,0,0.14)]",
    shadowPressed: "group-active:shadow-[0_6px_10px_-4px_rgba(221,154,20,0.55),inset_4px_5px_10px_rgba(0,0,0,0.28),inset_-2px_-2px_6px_rgba(255,255,255,0.22)]",
    discGradient: "bg-[radial-gradient(circle_at_35%_28%,rgba(255,215,120,0.35),rgba(120,70,0,0.4))]",
    discShadow: "shadow-[inset_0_3px_6px_rgba(0,0,0,0.22),inset_0_-2px_3px_rgba(255,255,255,0.25),0_1px_0_rgba(255,255,255,0.25)]",
    cutClass: "fill-[#c98a0a] stroke-[#c98a0a]",
  },
};

const categories: EmergencyCategory[] = [
  {
    id: "fire",
    tone: "fire",
    label: "Sunog",
    icon: (cut) => (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-[64%] h-[64%] overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]">
        <path fill="#fff" d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
        <path className={cut} d="M12 21a3 3 0 0 0 3-3c0-1.5-1-2.2-1.6-3.2-.5-.8-.9-1.6-1.4-2.6-.5 1-.9 1.8-1.4 2.6C10 15.8 9 16.5 9 18a3 3 0 0 0 3 3z" />
      </svg>
    ),
  },
  {
    id: "disaster",
    tone: "disaster",
    label: "Aksidente",
    icon: (cut) => (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-[64%] h-[64%] overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]">
        <path fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <g className={cut} strokeWidth="2.4" strokeLinecap="round">
          <line x1="12" y1="9" x2="12" y2="14" />
          <line x1="12" y1="17.5" x2="12.01" y2="17.5" />
        </g>
      </svg>
    ),
  },
  {
    id: "crime",
    tone: "crime",
    label: "Krimen",
    icon: (cut) => (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-[64%] h-[64%] overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]">
        <path d="M7.5 11V6.5a2.2 2.2 0 0 1 4.4 0M16.5 11V9" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="7.5" cy="16" r="5" fill="#fff" />
        <circle cx="16.5" cy="16" r="5" fill="#fff" />
        <circle cx="7.5" cy="16" r="1.9" className={cut} />
        <circle cx="16.5" cy="16" r="1.9" className={cut} />
      </svg>
    ),
  },
  {
    id: "medical",
    tone: "medical",
    label: "Medikal",
    icon: () => (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-[64%] h-[64%] overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]">
        <path fill="#fff" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" />
      </svg>
    ),
  },
  {
    id: "missing",
    tone: "missing",
    label: (
      <>
        Nawawalang
        <br />
        Tao
      </>
    ),
    icon: (cut) => (
      <svg viewBox="0 0 24 24" aria-hidden="true" className="w-[64%] h-[64%] overflow-visible drop-shadow-[0_2px_2px_rgba(0,0,0,0.25)]">
        <path fill="#fff" d="M3.5 21.5c0-4.4 3.8-7.5 8.5-7.5s8.5 3.1 8.5 7.5z" />
        <circle cx="12" cy="8" r="5" fill="#fff" />
        <g className={cut} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10.4 6.9a1.7 1.7 0 1 1 2.4 1.5c-.5.3-.8.6-.8 1.1" />
          <line x1="12" y1="11.4" x2="12.01" y2="11.4" />
        </g>
      </svg>
    ),
  },
];

// Reads the length of a video file, in seconds, without uploading it. Used for the phone-camera fallback.
function getClipDuration(clip: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(clip);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Hindi mabasa ang video."));
    };
    video.src = url;
  });
}

export default function ReportingDashboard() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- Pre-existing Codebase States ---
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // --- Temporary Layout Form Buffers ---
  const [chosenCategory, setChosenCategory] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [clipUrl, setClipUrl] = useState<string | null>(null); // preview URL for the clip
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);

  // Sheet flow: clip → notes → where → (map, only for "Hindi, ibang lugar")
  const [step, setStep] = useState<Step>("clip");

  // Actual File
  const [file, setFile] = useState<File | null>(null);

  // Location state
  // reporterGps: the reporter's own GPS, always sent as the reporter location.
  // pin: the emergency location picked on the map. Only sent as pinned when the reporter chose "Hindi, ibang lugar".
  const [reporterGps, setReporterGps] = useState<LatLng | null>(null);
  const [pin, setPin] = useState<LatLng | null>(null);
  const [mapTarget, setMapTarget] = useState<FlyTarget | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const OUTSIDE_NOTICE = "Nasa labas ng Barangay Greater Lagro ang lokasyong ito.";

  // The notice disappears after 3 seconds.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  // Place search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const busy = locating || isSubmitting;

  // Free the preview URL when the clip is replaced, retaken, cancelled, or the page unmounts.
  useEffect(() => {
    return () => {
      if (clipUrl) URL.revokeObjectURL(clipUrl);
    };
  }, [clipUrl]);

  const getPosition = (options?: PositionOptions): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, options);
    });
  };

  // Gets the reporter's GPS and saves it as reporterGps. Also sets it as the pin when asPin is true.
  const locateMe = async (asPin = true): Promise<LatLng | null> => {
    setLocating(true);
    setLocateError(null);
    try {
      const pos = await getPosition({ enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
      const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setReporterGps(next);
      if (asPin && ENFORCE_BARANGAY_BOUNDARY && !isInsideBarangay(next.lat, next.lng)) {
        setNotice(OUTSIDE_NOTICE);
        return next;
      }
      if (asPin) {
        setPin(next);
        setMapTarget({ ...next, key: Date.now() });
      }
      return next;
    } catch {
      setLocateError("Hindi makuha ang GPS. Subukan ulit o piliin ang ibang lugar sa mapa.");
      return null;
    } finally {
      setLocating(false);
    }
  };

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q || searching) return;
    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchPlaces(q);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError("Walang nakitang lugar. I-drag na lang ang pin sa mapa.");
      }
    } catch {
      setSearchError("Hindi gumana ang search. Subukan ulit.");
    } finally {
      setSearching(false);
    }
  };

  const pickResult = (r: GeoResult) => {
    const next = { lat: r.lat, lng: r.lng };
    if (ENFORCE_BARANGAY_BOUNDARY && !isInsideBarangay(next.lat, next.lng)) {
      setNotice(OUTSIDE_NOTICE);
      return;
    }
    setPin(next);
    setMapTarget({ ...next, key: Date.now() });
    setSearchResults([]);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  // 1. Core Category Event Handler: opens the in-app recorder
  const handleCategoryClick = (category: string) => {
    setChosenCategory(category);
    setPin(null);
    setReporterGps(null);
    setMapTarget(null);
    setLocateError(null);
    setReportError(null);
    setSearchQuery("");
    setSearchResults([]);
    setSearchError(null);
    setDescription("");

    if (SKIP_CLIP) {
      // Temporary: go straight to the notes step, no clip. The submit already skips the upload when there is no file.
      setFile(null);
      setClipUrl(null);
      setRecorderOpen(false);
      setStep("notes");
      setIsPopupOpen(true);
      return;
    }

    setRecorderOpen(true);
  };

  // Shows the clip on the preview sheet, starting at the clip step.
  const openClipSheet = (clip: File) => {
    setFile(clip);
    setClipUrl(URL.createObjectURL(clip));
    setRecorderOpen(false);
    setStep("clip");
    setIsPopupOpen(true);
  };

  // Phone-camera fallback: check the length, then show the sheet.
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    try {
      const duration = await getClipDuration(selected);
      if (!Number.isFinite(duration) || duration > MAX_CLIP_SECONDS + CLIP_TOLERANCE) {
        setReportError(`Masyadong mahaba ang video. Kuhanan ng hanggang ${MAX_CLIP_SECONDS} segundo lang.`);
        return;
      }
    } catch {
      setReportError("Hindi mabasa ang video. Subukan ulit.");
      return;
    }

    openClipSheet(selected);
  };

  // Recorder fallback: the browser can't record in-app, so use the phone's camera.
  const handleFallbackToInput = () => {
    setRecorderOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleRetake = () => {
    setClipUrl(null);
    setIsPopupOpen(false);
    setRecorderOpen(true);
  };

  const handleCancel = () => {
    setRecorderOpen(false);
    setIsPopupOpen(false);
    setStep("clip");
    setClipUrl(null);
    setFile(null);
    setDescription("");
    setPin(null);
    setReporterGps(null);
    setMapTarget(null);
    setSearchQuery("");
    setSearchResults([]);
    setSearchError(null);
    setLocateError(null);
    setReportError(null);
    setChosenCategory(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // 2. Sends the report.
  // gps: the reporter's own location (null if GPS was not available).
  // pinnedAt: the emergency location picked on the map. Only passed for "Hindi, ibang lugar".
  const submitReport = async (gps: LatLng | null, pinnedAt: LatLng | null) => {
    if (isSubmitting || !chosenCategory) return;

    setIsSubmitting(true);
    setReportError(null);

    try {
      const result = await createEmergencyRequest(
        chosenCategory,
        gps ? { latitude: gps.lat, longitude: gps.lng } : null,
        description,
        pinnedAt ? { latitude: pinnedAt.lat, longitude: pinnedAt.lng } : null
      );

      if (!result.success) {
        setReportError(result.error || "Could not submit your report.");
        setIsSubmitting(false);
        return;
      }

      // Upload the clip using the File object, not the preview URL
      if (result.isNewRequest && file && file.size > 0 && result.emergencyId && result.residentId) {
        const supabase = createClient();
        const fileExt = file.name.split(".").pop()?.toLowerCase() || "mp4";
        const filePath = `${result.residentId}/${Date.now()}.${fileExt}`;

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from("emergency-clips")
          .upload(filePath, file, {
            contentType: file.type || "video/mp4",
            upsert: false,
          });

        if (uploadError) {
          console.error("Clip upload failed:", uploadError.message);
        } else if (uploadData) {
          await attachEmergencyClip(result.emergencyId, uploadData.path);
        }
      }

      // Tell the call page to connect on arrival, so the resident is in the call immediately.
      // One-shot: the call page clears this flag when it reads it.
      if (result.emergencyId) {
        try {
          localStorage.setItem(`resident-call-${result.emergencyId}`, "autojoin");
        } catch {}
      }

      router.push(`/pwa/resident/call/${result.roomId}?token=${result.livekitToken}`);
    } catch (error) {
      console.error("Failed to create emergency request:", error);
      setReportError(
        error instanceof Error
          ? error.message
          : "Could not submit your report. Please try again."
      );
      setIsSubmitting(false);
    }
  };

  // "Oo, nandito ako": use the GPS as the location and send straight away. Not pinned.
   // "Oo, nandito ako": use the GPS as the location and send straight away. Not pinned.
  const handleHere = async () => {
    const gps = await locateMe(false);
    if (!gps) return; // locateError is shown; the reporter can pick "Hindi, ibang lugar" instead
    if (ENFORCE_BARANGAY_BOUNDARY && !isInsideBarangay(gps.lat, gps.lng)) {
      setLocateError(OUTSIDE_NOTICE); // shown on this screen; the report is not sent
      return;
    }
    await submitReport(gps, null);
  };

  // "Hindi, ibang lugar": open the map. The report is sent from the map once a pin is set.
  const handleOtherPlace = async () => {
    if (!pin) {
      await locateMe(true); // start the pin at GPS if we can; otherwise the map opens at the default center
    }
    setStep("map");
  };

  // "Kumpirmahin ang lokasyon" on the map: send the report as pinned.
  const handleConfirmPin = () => {
    if (!pin) return;
    submitReport(reporterGps, pin);
  };

  const handleLogout = async () => {
    setIsMenuOpen(false);
    await logout('resident', getDeviceToken() ?? undefined);
  };

  const stepIndex = step === "clip" ? 0 : step === "notes" ? 1 : 2;

  return (
    <div className="h-dvh overflow-y-auto overscroll-contain flex justify-center text-[#0a0a0a] bg-white motion-reduce:transition-none relative">
      <div className="w-full max-w-105 min-h-max px-[1.4rem] pb-8 flex flex-col relative">

        {/* Phone-camera fallback input, used only when in-app recording isn't available */}
        <input
          type="file"
          ref={fileInputRef}
          accept="video/*"
          capture="environment"
          className="hidden"
          onChange={handleFileChange}
        />

        {/* In-app 5-second clip recorder */}
        {recorderOpen && (
          <ClipRecorder
            onCapture={openClipSheet}
            onCancel={handleCancel}
            onFallback={handleFallbackToInput}
          />
        )}

        {/* Header Block with Dropdown */}
        <header className="relative pt-4 z-10" ref={menuRef}>
          <button
            type="button"
            className="absolute right-0 top-4 grid h-11 w-11 place-items-center text-zinc-800"
            aria-label="Open announcement inbox"
            onClick={() => router.push("/pwa/resident/announcements")}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.311 6.022c1.733.64 3.56 1.085 5.455 1.31m5.713 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
            </svg>
          </button>

          <button
            type="button"
            className="box-border w-11 h-11 -ml-2 flex flex-col justify-center items-center gap-1.25 cursor-pointer [-webkit-tap-highlight-color:transparent] active:opacity-55 focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-[#111] focus-visible:outline-offset-2 focus-visible:rounded-lg"
            aria-label="Open menu"
            aria-expanded={isMenuOpen}
            onClick={(e) => {
              e.stopPropagation();
              setIsMenuOpen((open) => !open);
            }}
          >
            <span className="block w-6 h-0.75 rounded-xs bg-[#111]" />
            <span className="block w-6 h-0.75 rounded-xs bg-[#111]" />
            <span className="block w-6 h-0.75 rounded-xs bg-[#111]" />
          </button>

          {/* Action Dropdown Menu */}
          <div
            className={`absolute top-[calc(100%+4px)] left-0 min-w-[170px] p-1.5 rounded-2xl border border-[rgba(255,255,255,0.85)] bg-linear-to-br from-[#fbfcff] to-[#d9e1ed] shadow-[8px_10px_22px_rgba(100,115,140,0.35),-4px_-4px_12px_rgba(255,255,255,0.8),inset_1px_1px_0_rgba(255,255,255,0.9)] transform-gpu origin-top-left transition-all duration-140 ${
              isMenuOpen ? "opacity-100 visible translate-y-0 scale-100" : "opacity-0 invisible -translate-y-1.5 scale-[0.97]"
            }`}
            role="menu"
          >
            <button
              type="button"
              role="menuitem"
              className="box-border mb-1.5 block w-full rounded-[12px] bg-white/80 px-4 py-3 text-left font-bold text-zinc-800 hover:bg-white"
              onClick={() => {
                setIsMenuOpen(false);
                router.push("/pwa/resident/settings");
              }}
            >
              Account & App Settings
            </button>
            <button
              type="button"
              role="menuitem"
              className="box-border mb-1.5 block w-full rounded-[12px] bg-white/80 px-4 py-3 text-left font-bold text-zinc-800 hover:bg-white"
              onClick={() => {
                setIsMenuOpen(false);
                router.push("/pwa/resident/history");
              }}
            >
              Emergency History
            </button>
            <button
              type="button"
              role="menuitem"
              className="box-border mb-1.5 block w-full rounded-[12px] bg-white/80 px-4 py-3 text-left font-bold text-zinc-800 hover:bg-white"
              onClick={() => {
                setIsMenuOpen(false);
                router.push("/pwa/resident/blotter");
              }}
            >
              Blotter Report
            </button>
            <button
              type="button"
              role="menuitem"
              className="box-border block w-full px-4 py-3 border border-[#a92828] rounded-xl cursor-pointer font-extrabold text-white bg-linear-to-br from-[#f05b5b] via-[#c93636]_55% to-[#a92323] shadow-[0_4px_8px_rgba(169,35,35,0.35),inset_0_1px_0_rgba(255,255,255,0.45)] active:translate-y-px active:shadow-[inset_3px_3px_6px_rgba(100,10,10,0.45)] focus-visible:outline-solid focus-visible:outline-3 focus-visible:outline-[#111] focus-visible:outline-offset-2"
              onClick={handleLogout}
            >
              Log Out
            </button>
          </div>
        </header>

        {/* Dynamic Context View */}
        <main className="flex-1 flex flex-col">
          <h1 className="my-4 mb-[1.9rem] text-center text-[1.45rem] leading-tight font-extrabold">
            Pindutin ng kategorya para
            <br />
            masimulan ang inyong report.
          </h1>

          {reportError && !isPopupOpen && (
            <p className="mt-[-1rem] mb-4 p-3 border border-[#b42318] rounded-[0.75rem] text-[#8a1c13] bg-[#fff1f0] text-[0.9rem] text-center" role="alert">
              {reportError}
            </p>
          )}

          {/* Matrix Grid Layout Matrix */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-[1.6rem]">
            {categories.map((cat, index) => {
              const currentTone = toneStyles[cat.tone];
              const isPressed = pressedId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={isSubmitting}
                  className={`group flex flex-col items-center gap-3 cursor-pointer [-webkit-tap-highlight-color:transparent] focus-visible:outline-none transition-transform duration-200 hover:-translate-y-1 active:translate-y-0 ${
                    categories.length === 5 && index === 4 ? "col-span-2 mx-auto w-1/2" : ""
                  }`}
                  onClick={() => handleCategoryClick(cat.id)}
                  onPointerDown={() => setPressedId(cat.id)}
                  onPointerUp={() => setPressedId(null)}
                  onPointerLeave={() => setPressedId(null)}
                  onPointerCancel={() => setPressedId(null)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") setPressedId(cat.id);
                  }}
                  onKeyUp={(e) => {
                    if (e.key === " " || e.key === "Enter") setPressedId(null);
                  }}
                >
                  <span
                    className={`relative w-full aspect-[1.22/1] ${categories.length === 5 && index === 4 ? "max-w-[172px]" : ""} grid place-items-center rounded-[26px] border bg-linear-to-br transition-all duration-140 before:content-[''] before:absolute before:inset-0 before:rounded-inherit before:bg-linear-to-b before:from-white/22 before:to-transparent before:to-[45%] before:pointer-events-none group-hover:brightness-104 group-focus-visible:outline-solid group-focus-visible:outline-3 group-focus-visible:outline-[#111] group-focus-visible:outline-offset-[3px] motion-reduce:transition-none ${
                      currentTone.border
                    } ${currentTone.bgGradient} ${
                      isPressed
                        ? `${currentTone.shadowPressed} translate-y-[3px]`
                        : currentTone.shadowNormal
                    }`}
                  >
                    <span className={`relative w-[56%] aspect-square grid place-items-center rounded-full ${currentTone.discGradient} ${currentTone.discShadow}`}>
                      {cat.icon(currentTone.cutClass)}
                    </span>
                  </span>

                  <span className="text-[1.3rem] leading-[1.1] font-extrabold text-center text-[#0a0a0a]">
                    {cat.label}
                  </span>
                </button>
              );
            })}
          </div>
        </main>

        <p className="mt-auto pt-8 pb-4 text-center text-sm font-semibold italic tracking-wide text-zinc-500">
          pindot mo, rescue ko
        </p>

        {/* FULL-SCREEN LOCATION PICKER (step "map", only for "Hindi, ibang lugar") */}
        {isPopupOpen && step === "map" && (
          <div className="fixed inset-0 z-[60] mx-auto flex max-w-105 flex-col bg-white">
            <div className="relative min-h-0 flex-1">
              <ReportMap
                className="h-full w-full"
                pin={pin}
                fallbackCenter={DEFAULT_CENTER}
                target={mapTarget}
                onPinChange={setPin}
                onOutside={() => setNotice(OUTSIDE_NOTICE)}
                notice={notice}
              />

              {/* Floating back button + search */}
              <div className="absolute left-3 right-3 top-3 z-[1000] flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchResults([]);
                      setSearchError(null);
                      setStep("where");
                    }}
                    disabled={isSubmitting}
                    aria-label="Balik"
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-zinc-800 shadow-[0_6px_20px_rgba(0,0,0,0.18)] active:scale-95 disabled:opacity-50"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 18l-6-6 6-6" />
                    </svg>
                  </button>

                  <div className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl bg-white p-1.5 pl-3 shadow-[0_6px_20px_rgba(0,0,0,0.18)]">
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
                    </svg>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSearch();
                        }
                      }}
                      placeholder="Hanapin ang kalye o landmark"
                      aria-label="Hanapin ang lugar"
                      className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-[#0a0a0a] outline-none placeholder:text-zinc-400"
                    />
                    <button
                      type="button"
                      onClick={handleSearch}
                      disabled={searching || !searchQuery.trim()}
                      className="rounded-xl bg-[#111] px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                    >
                      {searching ? "..." : "Hanapin"}
                    </button>
                  </div>
                </div>

                {searchError && (
                  <p className="rounded-xl bg-white p-2.5 text-xs text-[#8a1c13] shadow" role="alert">
                    {searchError}
                  </p>
                )}

                {searchResults.length > 0 && (
                  <ul className="flex max-h-48 flex-col overflow-y-auto rounded-2xl bg-white shadow-[0_6px_20px_rgba(0,0,0,0.18)]">
                    {searchResults.map((r, i) => (
                      <li key={`${r.lat}-${r.lng}-${i}`} className="border-b border-zinc-100 last:border-b-0">
                        <button
                          type="button"
                          onClick={() => pickResult(r)}
                          className="w-full px-3 py-2.5 text-left text-xs text-zinc-800 hover:bg-zinc-50"
                        >
                          {r.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Bottom action card */}
            <div className="shrink-0 space-y-3 rounded-t-3xl border-t border-zinc-100 bg-white px-5 pb-6 pt-4 shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
              <div>
                <p className="text-sm font-extrabold text-zinc-900">Lokasyon ng emergency</p>
                <p className="text-xs text-zinc-500">I-drag ang pin o i-tap ang mapa para ilipat.</p>
              </div>

              <button
                type="button"
                onClick={() => locateMe()}
                disabled={busy}
                className="w-full rounded-[18px] border border-zinc-300 py-3 text-sm font-bold text-zinc-800 transition hover:bg-zinc-100 disabled:opacity-50"
              >
                {locating ? "Kinukuha ang lokasyon..." : "Kunin lokasyon ko"}
              </button>

              {locateError && (
                <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">{locateError}</p>
              )}

              {reportError && (
                <p className="rounded-xl border border-[#b42318] bg-[#fff1f0] p-2.5 text-xs text-[#8a1c13]" role="alert">
                  {reportError}
                </p>
              )}

              <button
                type="button"
                onClick={handleConfirmPin}
                disabled={!pin || busy}
                className="w-full rounded-[18px] bg-[#111] py-4 text-center font-extrabold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-50"
              >
                {isSubmitting ? "Ipinapadala..." : "Kumpirmahin ang lokasyon"}
              </button>
            </div>
          </div>
        )}

        {/* STEP SHEET: clip → notes → where */}
        {isPopupOpen && step !== "map" && (
          <div className="absolute inset-0 bg-black/50 backdrop-blur-xs flex items-end justify-center z-50">
            <div className="w-full max-h-[92dvh] overflow-y-auto bg-white rounded-t-4xl px-6 pt-3 pb-6 shadow-[0_-8px_32px_rgba(0,0,0,0.15)] flex flex-col gap-5 border-t border-zinc-100 max-w-105">
              <div className="w-12 h-1.5 bg-zinc-200 rounded-full mx-auto" />

              {/* Step indicator */}
              <div className="flex justify-center gap-1.5" aria-label={`Hakbang ${stepIndex + 1} ng 3`}>
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={`h-1.5 w-8 rounded-full transition-colors ${
                      i <= stepIndex ? "bg-[#111]" : "bg-zinc-200"
                    }`}
                  />
                ))}
              </div>

              {reportError && (
                <p className="rounded-xl border border-[#b42318] bg-[#fff1f0] p-3 text-center text-[0.9rem] text-[#8a1c13]" role="alert">
                  {reportError}
                </p>
              )}

              {/* STEP 1: CLIP */}
              {step === "clip" && (
                <>
                  <h3 className="text-center text-[1.25rem] font-extrabold tracking-tight text-black">
                    Video ng emergency
                  </h3>
                  {clipUrl && (
                    <div className="w-full overflow-hidden rounded-3xl border border-zinc-100 bg-zinc-50 shadow-xs">
                      <video
                        src={clipUrl}
                        aria-label="Video ng emergency"
                        controls
                        autoPlay
                        muted
                        loop
                        playsInline
                        className="h-auto max-h-[46vh] w-full object-contain"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="self-center text-xs font-bold text-zinc-500 underline"
                  >
                    Palitan ang video
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep("notes")}
                    className="w-full rounded-[18px] bg-[#111] py-4 text-center font-extrabold text-white shadow-lg transition active:scale-[0.98]"
                  >
                    Susunod
                  </button>
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="w-full rounded-[18px] bg-red-600 py-4 text-center font-extrabold text-white shadow-lg transition active:scale-[0.98]"
                  >
                    Cancel
                  </button>
                </>
              )}

              {/* STEP 2: NOTES */}
              {step === "notes" && (
                <>
                  <h3 className="text-center text-[1.25rem] font-extrabold tracking-tight text-black">
                    Anong mangyayari?
                  </h3>
                  <textarea
                    id="sheet-desc-area"
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Hal. may usok sa gusali, aksidente sa daan..."
                    className="w-full resize-none rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-sm leading-relaxed text-[#0a0a0a] focus:border-zinc-800 focus:outline-none"
                  />
                  <div className="grid grid-cols-[1fr_2fr] gap-3">
                    <button
                      type="button"
                      onClick={() => setStep("clip")}
                      className="rounded-[18px] border border-zinc-300 py-4 font-bold text-zinc-800"
                    >
                      Balik
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep("where")}
                      disabled={!description.trim()}
                      className="rounded-[18px] bg-[#111] py-4 text-center font-extrabold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-50"
                    >
                      Susunod
                    </button>
                  </div>
                </>
              )}

              {/* STEP 3: WHERE */}
              {step === "where" && (
                <>
                  <div className="flex flex-col items-center gap-2 text-center">
                    <div className="grid h-14 w-14 place-items-center rounded-full bg-red-50 text-red-600">
                      <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
                        <circle cx="12" cy="9.5" r="2.5" />
                      </svg>
                    </div>
                    <h3 className="text-[1.25rem] font-extrabold tracking-tight text-black">
                      Nasaan ang emergency?
                    </h3>
                    <p className="text-sm text-zinc-500">
                      Piliin kung nasaan ka para mabilis kang mahanap ng responder.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    {/* "Oo": GPS location, sent right away. */}
                    <button
                      type="button"
                      onClick={handleHere}
                      disabled={busy}
                      className="flex w-full items-center gap-4 rounded-[20px] bg-[#111] px-5 py-4 text-left text-white shadow-lg transition active:scale-[0.98] disabled:opacity-50"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/15">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                      <span className="flex flex-col">
                        <span className="font-extrabold">Oo, nandito ako</span>
                        <span className="text-xs text-white/70">Gagamitin ang GPS ng phone mo</span>
                      </span>
                    </button>

                    {/* "Hindi": pick the place on the map first. */}
                    <button
                      type="button"
                      onClick={handleOtherPlace}
                      disabled={busy}
                      className="flex w-full items-center gap-4 rounded-[20px] border border-zinc-200 bg-white px-5 py-4 text-left text-zinc-900 transition active:scale-[0.98] disabled:opacity-50"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-zinc-100">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2z" />
                          <path d="M9 4v14M15 6v14" />
                        </svg>
                      </span>
                      <span className="flex flex-col">
                        <span className="font-extrabold">Hindi, ibang lugar</span>
                        <span className="text-xs text-zinc-500">Ilagay ang pin sa mapa</span>
                      </span>
                    </button>
                  </div>

                  {(locating || isSubmitting) && (
                    <p className="text-center text-xs font-semibold text-zinc-500">
                      {isSubmitting ? "Ipinapadala ang report..." : "Kinukuha ang GPS..."}
                    </p>
                  )}

                  {locateError && (
                    <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">{locateError}</p>
                  )}

                  <button
                    type="button"
                    onClick={() => setStep("notes")}
                    disabled={busy}
                    className="self-center text-sm font-bold text-zinc-500 underline disabled:opacity-40"
                  >
                    Balik
                  </button>
                </>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}