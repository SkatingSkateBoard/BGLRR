"use client";

import { use, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { getActiveEmergencyCall } from "@/app/actions/resident";
import CallShell from "@/components/call/call-shell";
import type { LatLng } from "@/app/hooks/useLiveLocation";
import ResidentStyleCallPanel from "@/components/call/resident-style-call-panel";
import { usePreviewMode } from "@/lib/usePreviewMode";
import { useSearchParams } from "next/navigation";

import styles from "./page.module.css";

const DASHBOARD = "/pwa/resident/dashboard";
const SNAPSHOT_MS = 60000;

interface PageProps {
  params: Promise<{ "room-id": string }>;
}

// Only used when the emergency ends. The call itself has no exit.
function Fallback({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-zinc-950 px-6 text-center text-white">
      {children}
      <Link
        href={DASHBOARD}
        className="w-full max-w-xs rounded-2xl bg-white px-4 py-3.5 text-center text-sm font-bold text-zinc-900"
      >
        Back to dashboard
      </Link>
    </div>
  );
}

export default function CallPage({ params }: PageProps) {
  const { "room-id": roomId } = use(params);
  const searchParams = useSearchParams();
  const previewMode = usePreviewMode();
  const previewCategory = searchParams.get("category");
  const [supabase] = useState(() => createClient());
  const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL || "ws://localhost:7880";
  const emergencyId = Number(roomId.replace("emergency-", ""));
  const callKey = `resident-call-${emergencyId}`;

  const [ended, setEnded] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(previewCategory);
  const [autoJoin, setAutoJoin] = useState(false);
  const latestFixRef = useRef<LatLng | null>(null);

  // Set by the report page right before it redirects here. Read once, then cleared,
  // so a refresh or a return to this route shows the join screen instead.
  useEffect(() => {
    if (localStorage.getItem(callKey) === "autojoin") {
      localStorage.setItem(callKey, "joined");
      setAutoJoin(true);
    }
  }, [callKey]);

  // Called by the shell on Join and Rejoin, and on auto-join.
  const fetchSession = useCallback(async (): Promise<
    { token: string; serverUrl: string } | { error: string }
  > => {
    const active = await getActiveEmergencyCall();
    if (!active || active.roomId !== roomId) {
      return { error: "This emergency is no longer active." };
    }
    return { token: active.livekitToken, serverUrl };
  }, [roomId, serverUrl]);

  // Load the current status once, so the join screen has it before any realtime update.
  useEffect(() => {
    if (Number.isNaN(emergencyId)) return;
    supabase
      .from("tbl_emergency_req")
      .select("status, category")
      .eq("id", emergencyId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.status) setStatus(data.status);
        if (data?.category) setCategory(data.category);
      });
  }, [supabase, emergencyId]);

  // Status changes end the call when resolved, and keep the join screen current otherwise.
  useEffect(() => {
    if (Number.isNaN(emergencyId)) return;
    const channel = supabase
      .channel(`resident-call-${emergencyId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "tbl_emergency_req", filter: `id=eq.${emergencyId}` },
        (payload) => {
          const next = payload.new?.status as string | undefined;
          if (!next) return;
          setStatus(next);
          if (next === "resolved") setEnded("This emergency has been resolved.");
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "tbl_emergency_req", filter: `id=eq.${emergencyId}` },
        () => setEnded("This emergency is no longer active.")
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, emergencyId]);

  // Durable snapshot only. Live location goes through Realtime in the shell.
  const saveSnapshot = useCallback(async () => {
    const fix = latestFixRef.current;
    if (!fix || Number.isNaN(emergencyId)) return;
    const { error } = await supabase
      .from("tbl_emergency_req")
      .update({
        current_latitude: fix.lat,
        current_longitude: fix.lng,
        updated_at: new Date().toISOString(),
      })
      .eq("id", emergencyId);
    if (error) console.error("Failed to save location snapshot:", error.message);
  }, [supabase, emergencyId]);

  // Called by the shell on every GPS fix. The first fix saves right away.
  const handleFix = useCallback(
    (fix: LatLng) => {
      const isFirst = latestFixRef.current === null;
      latestFixRef.current = fix;
      if (isFirst) saveSnapshot();
    },
    [saveSnapshot]
  );

  useEffect(() => {
    const timer = setInterval(saveSnapshot, SNAPSHOT_MS);
    return () => clearInterval(timer);
  }, [saveSnapshot]);

  if (ended) return <Fallback>{ended}</Fallback>;

  return (
    <main className={`${styles.page} h-dvh font-sans antialiased overflow-hidden select-none`}>
      <CallShell
        role="resident"
        emergencyId={emergencyId}
        roomKey={roomId}
        supabase={supabase}
        fetchToken={fetchSession}
        preview={previewMode}
        category={category}
        autoJoin={autoJoin}
        onJoined={() => {
          try {
            localStorage.setItem(callKey, "joined");
          } catch {}
        }}
        onMyFix={handleFix}
        status={status}
        callPanel={<ResidentStyleCallPanel roomId={roomId} role="resident" category={category} />}
      />
    </main>
  );
}