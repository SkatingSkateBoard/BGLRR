import { useEffect, useState } from "react";

export type TabId = "pending" | "active" | "on-standby" | "resolving";

export type Resident = {
  id: number;
  first_name: string;
  middle_name?: string | null;
  last_name: string;
  suffix?: string | null;
};

// Raw row from tbl_emergency_req joined with tbl_resident.
export type EmergencyRequest = {
  id: number;
  resident: Resident | null;
  category: string | null;
  status: string;
  created_at: string;
};

// Flat shape the list renders.
export type EmergencyRow = {
  id: number;
  createdAt: string;
  category: string | null;
  status: string;
  residentName: string | null;
};

export const statusOf = (status: string | null | undefined) =>
  (status ?? "").trim().toLowerCase();

export function fullName(resident: Resident | null) {
  if (!resident) return "";
  return [
    resident.first_name,
    resident.middle_name?.trim(),
    resident.last_name,
    resident.suffix?.trim(),
  ]
    .filter(Boolean)
    .join(" ");
}

export function toRow(req: EmergencyRequest): EmergencyRow {
  return {
    id: req.id,
    createdAt: req.created_at,
    category: req.category,
    status: statusOf(req.status),
    residentName: fullName(req.resident) || null,
  };
}

// "12 secs ago", "3 min ago", "2 hr ago", then a full date.
export function formatAgo(iso: string, nowMs: number) {
  const diff = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff} ${diff === 1 ? "sec" : "secs"} ago`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  return new Date(iso).toLocaleString("en-PH");
}

// Re-renders on an interval so relative times stay current.
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, intervalMs);
    // Background tabs and sleeping phones throttle timers, so refresh when the page is shown again.
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}