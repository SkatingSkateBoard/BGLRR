"use client";

import { useAppDialog } from "@/components/shared/app-dialog";
import * as React from "react";
import { useTransition, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { DynamicIcon } from "lucide-react/dynamic";
import { createClient } from "@/utils/supabase/client";
import { EmergencyListItems } from "./emergency-sub/EmergencyListItems";
import { EmergencyDetails } from "./emergency-sub/EmergencyDetails";
import {
  EmergencyRequest,
  EmergencyRow,
  TabId,
  toRow,
  useNow,
} from "./emergency-sub/emergency-utils";
import {
  acceptEmergencyRequest,
  joinEmergencyCall,
} from "@/app/(Operator-Browser)/operator/dashboard/actions";
import {
  getOperatorCallSummary,
  type OperatorCallSummary,
} from "@/app/actions/operator-call-actions";
import { useOperatorLocations } from "@/app/hooks/useOperatorLocation";
import { useBackupLocations } from "@/app/hooks/useIncidentTeam";
import type { LatLng } from "@/app/hooks/useLiveLocation";

// Leaflet needs `window`, so the map loads on the client only.
const CallMap = dynamic(() => import("@/components/call/call-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center text-xs text-gray-400">
      Loading map…
    </div>
  ),
});

// Confirm this matches your Supabase storage bucket name.
// The bucket is private, so clips are opened with signed URLs.
const EMERGENCY_CLIP_BUCKET = "emergency-clips";
const CLIP_URL_TTL_SEC = 3600;

const mainScreenClass = `
    grid grid-cols-1 grid-rows-1 w-full h-full items-center justify-center p-6 gap-7
  `;

const screenContentClass = `
    grid grid-rows-8 h-full w-full gap-1
  `;

const screenContentWindowClass = `
    flex flex-col bg-white border-2 border-gray-200 p-5 rounded-sm transition-colors
  `;

const headerTabsClass = `
    flex flex-row w-full py-2 items-start gap-3 px-3 h-auto
  `;

const headerTabsButtonClass = `
    flex justify-center items-center h-full w-auto px-4 py-2
    text-gray-500
    rounded-md cursor-pointer hover:bg-gray-200
  `;

const headerTabsButtonActiveClass = `
    flex justify-center items-center h-full w-auto px-4 py-2
    text-indigo-700 bg-indigo-100 font-semibold
    rounded-md cursor-pointer hover:bg-indigo-200
  `;

const filterPageLabelClass = `
    flex flex-row justify-center items-center text-gray-500
  `;

const catergoryHeaderLabelsClass = `
    grid w-full h-10 text-gray-400 border-b-2 border-gray-100
  `;

const providedButtonClass = `
    bg-white rounded-lg border-2 border-gray-200 p-1 text-gray-400 px-5 cursor-pointer w-auto
    hover:bg-indigo-800 hover:text-white
    disabled:opacity-40 disabled:cursor-default disabled:hover:bg-white disabled:hover:text-gray-400
  `;

const callButtonsColClass = `
    w-full mt-auto grid grid-cols-[1fr_1fr] gap-3 h-10
  `;

const cancelButtonClass = `
    bg-red-200 border rounded-xl border-red-500
    cursor-pointer hover:bg-red-300
  `;

const acceptButtonClass = `
    bg-green-300 border rounded-xl border-green-600 text-green-900
    cursor-pointer hover:bg-green-400
    disabled:opacity-50 disabled:cursor-default
  `;

const TABS: { key: TabId; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "active", label: "Active" },
  { key: "on-standby", label: "Standby" },
  { key: "resolving", label: "Claimed" },
];

const MAX_ITEMS_PER_PAGE = 99;

type MapFocus = { lat: number; lng: number; nonce: number };

export function EmergenciesScreen() {
  const { notify, dialog } = useAppDialog("operator");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [supabase] = React.useState(() => createClient());
  const [requests, setRequests] = React.useState<EmergencyRequest[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [activeTab, setActiveTab] = React.useState<TabId>("pending");
  const [currentPage, setPage] = React.useState(1);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [summary, setSummary] = React.useState<OperatorCallSummary | null>(
    null,
  );
  const [summaryLoading, setSummaryLoading] = React.useState(false);

  const [clipUrl, setClipUrl] = React.useState<string | null>(null);
  const [showClip, setShowClip] = React.useState(false);
  const [focus, setFocus] = React.useState<MapFocus | null>(null);

  const [fitCount, setFitCount] = React.useState(MAX_ITEMS_PER_PAGE);
  const handleFitChange = useCallback(
    (n: number) => setFitCount((prev) => (prev === n ? prev : n)),
    [],
  );

  const nowMs = useNow(1000);

  // ---- Load and subscribe ---------------------------------------------------
  React.useEffect(() => {
    let cancelled = false;

    async function fetchExistingRequests() {
      const { data, error } = await supabase
        .from("tbl_emergency_req")
        .select(
          "*, resident:tbl_resident(id, first_name, middle_name, last_name, suffix)",
        )
        .order("created_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        console.error("Error loading emergencies:", error);
      } else {
        setRequests((data ?? []) as EmergencyRequest[]);
      }
      setLoading(false);
    }

    fetchExistingRequests();

    const channel = supabase
      .channel("operator-emergency-requests")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tbl_emergency_req" },
        async (payload) => {
          if (payload.eventType === "DELETE") {
            const targetId = payload.old?.id;
            if (targetId) {
              setRequests((current) =>
                current.filter((req) => req.id !== targetId),
              );
            }
            return;
          }

          if (payload.eventType === "UPDATE") {
            const targetId = payload.new?.id;
            const updatedStatus = payload.new?.status;
            if (updatedStatus) {
              setRequests((current) =>
                current.map((req) =>
                  req.id === targetId ? { ...req, status: updatedStatus } : req,
                ),
              );
            }
            return;
          }

          if (payload.eventType === "INSERT") {
            const newRow = payload.new;
            if (!newRow) return;

            try {
              const targetResidentId = newRow.resident_id;
              if (!targetResidentId) {
                console.error("Insert payload missing resident_id.");
                return;
              }

              const { data: resident, error: resError } = await supabase
                .from("tbl_resident")
                .select("id, first_name, middle_name, last_name, suffix")
                .eq("id", targetResidentId)
                .single();

              if (resError || !resident) {
                console.error("Could not fetch resident details:", resError);
                return;
              }

              const newRequest: EmergencyRequest = {
                id: newRow.id,
                created_at: newRow.created_at,
                category: newRow.category,
                status: newRow.status,
                resident,
              };

              setRequests((current) => {
                if (current.some((req) => req.id === newRequest.id))
                  return current;
                return [newRequest, ...current];
              });
            } catch (err) {
              console.error("Error while processing inserted row:", err);
            }
          }
        },
      )
      .subscribe((status) => {
        console.log("Realtime channel status:", status);
      });

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  // ---- Derived lists --------------------------------------------------------
  const rows = useMemo(() => requests.map(toRow), [requests]);

  const rowsByTab = useMemo(() => {
    const map: Record<TabId, EmergencyRow[]> = {
      pending: [],
      active: [],
      "on-standby": [],
      resolving: [],
    };
    for (const r of rows) {
      if (r.status === "pending") map.pending.push(r);
      else if (r.status === "active") map.active.push(r);
      else if (r.status === "on-standby") map["on-standby"].push(r);
      else if (r.status === "resolving") map.resolving.push(r);
    }
    return map;
  }, [rows]);

  const currentRows: EmergencyRow[] = rowsByTab[activeTab];
  const selectedRow = rows.find((r) => r.id === selectedId) ?? null;

    // ---- Live locations (view only) -------------------------------------------
  const status = selectedRow?.status;
  // Pending, active, on-standby, resolving: resident pin and operator's own pin are live.
  const liveOn =
    status === "pending" ||
    status === "active" ||
    status === "on-standby" ||
    status === "resolving";
  // Claimed (resolving): responders and backups are live as well.
  const claimed = status === "resolving";

  // Backups' positions (read-only, claimed only).
  const liveBackups = useBackupLocations(supabase, claimed ? selectedId : null);
  const {
    mine: operatorFix,
    resident: liveResident,
    responder: liveResponder,
  } = useOperatorLocations(supabase, `emergency-${selectedId ?? 0}`, liveOn, {
    announceInCall: false,
  });

  const incident = summary?.isPinned ? summary.pinned : null;

  const residentSource: "live" | "current" | "reported" | "none" =
    summary?.isPinned
      ? "reported"
      : liveOn && liveResident
        ? "live"
        : summary?.currentLocation
          ? "current"
          : summary?.reporter
            ? "reported"
            : "none";

  const residentPin: LatLng | null =
    residentSource === "live"
      ? liveResident
      : residentSource === "current"
        ? (summary?.currentLocation ?? null)
        : residentSource === "reported"
          ? (summary?.reporter ?? null)
          : null;

  const residentLabel: Record<typeof residentSource, string> = {
    live: "Live resident location",
    current: "Resident's last known location",
    reported: "Resident's reported location",
    none: "No resident location yet",
  };

  // ---- Clip (signed for the operator, loaded only when a row is selected) ---
  React.useEffect(() => {
    setClipUrl(null);
    setShowClip(false);
    if (selectedId === null) return;

    let cancelled = false;
    (async () => {
      const { data: req, error } = await supabase
        .from("tbl_emergency_req")
        .select("emergency_clip")
        .eq("id", selectedId)
        .single();

      if (error || !req?.emergency_clip) return;

      const { data, error: signError } = await supabase.storage
        .from(EMERGENCY_CLIP_BUCKET)
        .createSignedUrl(req.emergency_clip, CLIP_URL_TTL_SEC);

      if (signError) {
        console.error("Could not sign emergency clip:", signError.message);
        return;
      }
      if (!cancelled) setClipUrl(data?.signedUrl ?? null);
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedId, supabase]);

  // ---- Paging (page size comes from how many rows fit) ----------------------
  const itemsPerPage = Math.min(MAX_ITEMS_PER_PAGE, fitCount);
  const totalPages = Math.max(1, Math.ceil(currentRows.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const pageItems = currentRows.slice(
    (page - 1) * itemsPerPage,
    page * itemsPerPage,
  );

  const turnPage = (direction: 1 | -1) =>
    setPage(Math.min(totalPages, Math.max(1, page + direction)));

  // ---- Selection ------------------------------------------------------------
  // Clear the selection if its row leaves the current tab (claimed, deleted).
  React.useEffect(() => {
    if (selectedId !== null && !currentRows.some((r) => r.id === selectedId)) {
      setSelectedId(null);
    }
  }, [selectedId, currentRows]);

  // Load the summary once per selected row.
  React.useEffect(() => {
    if (selectedId === null) {
      setSummary(null);
      setSummaryLoading(false);
      return;
    }

    let cancelled = false;
    setSummary(null);
    setSummaryLoading(true);
    getOperatorCallSummary(selectedId)
      .then((res) => {
        if (!cancelled) setSummary(res.success ? res.data : null);
      })
      .catch((err) => {
        console.error("Could not load emergency summary:", err);
        if (!cancelled) setSummary(null);
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  function changeTab(tab: TabId) {
    setActiveTab(tab);
    setPage(1);
    setSelectedId(null);
  }

  // Pin button: center on the EMG pin if it exists, otherwise on the resident.
  function centerOnPin() {
    const target = incident ?? residentPin;
    if (!target) return;
    setFocus({ lat: target.lat, lng: target.lng, nonce: Date.now() });
  }

  function goToCall(result: { roomId?: string; livekitToken?: string }) {
    if (result.roomId && result.livekitToken) {
      router.push(
        `/operator/call/${result.roomId}?token=${encodeURIComponent(result.livekitToken)}`,
      );
    } else {
      notify("No call room was returned.");
    }
  }

  function handleAccept(requestId: number) {
    if (isPending) return;

    startTransition(async () => {
      try {
        const result = await acceptEmergencyRequest(requestId);

        if (!result.success) {
          notify(`Could not claim request: ${result.error}`);
          return;
        }

        goToCall(result);
      } catch (error) {
        notify(error instanceof Error ? error.message : "Error taking this request");
      }
    });
  }

  function handleJoin(requestId: number) {
    if (isPending) return;

    startTransition(async () => {
      try {
        const result = await joinEmergencyCall(requestId);

        if (!result.success) {
          notify(`Could not join call: ${result.error}`);
          return;
        }

        goToCall(result);
      } catch (error) {
        notify(error instanceof Error ? error.message : "Error joining this call");
      }
    });
  }

  const getTabLabel = (tab: TabId, label: string) =>
    `${label} (${rowsByTab[tab].length})`;

  const mapStatusText = !selectedRow
    ? "No Resident or Pinned Location displayed."
    : summary?.isPinned
      ? "Pinned emergency location"
      : residentLabel[residentSource];

  const canAct =
    selectedRow?.status === "pending" || selectedRow?.status === "active";

  const actionLabel =
    selectedRow?.status === "active" ? "Join Call" : "Accept Request";

  const canCenter = incident !== null || residentPin !== null;

  return (
    <div className={mainScreenClass}>
      {dialog}
      <div
        className={`${screenContentClass} grid-rows-[minmax(0,1.2fr)_minmax(0,1fr)]!`}
      >
        <div
          className={`${screenContentWindowClass} gap-5 min-h-0 overflow-hidden`}
        >
          <div className="flex flex-row items-center gap-5">
            <div className="flex flex-row gap-2 items-center text-indigo-800">
              <DynamicIcon name="map" size={22} strokeWidth={2.0} />
              Map Viewer
            </div>
            <DynamicIcon
              name="dot"
              size={22}
              className="text-gray-500"
              strokeWidth={2.0}
            />
            <div className="flex flex-row gap-2 items-center text-gray-500">
              <DynamicIcon name="pin" size={20} strokeWidth={2.0} />
              {mapStatusText}
            </div>
          </div>
          <div className="relative flex-1 min-h-0">
            <div className="absolute inset-0">
              <CallMap
                key={selectedId ?? "none"}
                className="h-full w-full min-h-0"
                incident={incident}
                resident={residentPin}
                responder={claimed ? liveResponder : null}
                backups={liveBackups}
                operator={operatorFix}
                focus={focus}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-[1.5fr_1fr] gap-5">
          {/* LEFT: tabs, header, list */}
          <div className="grid grid-rows-[auto_1fr]!">
            <div className={`${headerTabsClass} h-14!`}>
              {TABS.map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => changeTab(tab.key)}
                  className={`${headerTabsButtonClass} ${
                    activeTab === tab.key ? headerTabsButtonActiveClass : ""
                  }`}
                >
                  {getTabLabel(tab.key, tab.label)}
                </button>
              ))}
              <div
                className={`${filterPageLabelClass} ml-auto w-auto h-full gap-2 relative`}
              >
                Page {page} of {totalPages}
              </div>
            </div>

            <div className={screenContentWindowClass}>
              <div
                className={`${catergoryHeaderLabelsClass} items-start grid-cols-[0.8fr_1fr_1fr]`}
              >
                <p>Report Date</p>
                <p>Category</p>
                <p className="ml-auto">Resident</p>
              </div>

              <EmergencyListItems
                items={pageItems}
                page={page}
                onTurnPage={turnPage}
                onFitChange={handleFitChange}
                selectedId={selectedId}
                onSelect={setSelectedId}
                nowMs={nowMs}
              />
            </div>
          </div>

          {/* RIGHT: details and actions */}
          <div className="grid grid-rows-[auto_1fr]!">
            <div className={`${headerTabsClass} h-14! justify-end`}>
              <button
                className={`${providedButtonClass} h-full flex items-center px-4`}
                onClick={centerOnPin}
                disabled={!canCenter}
                title="Center on emergency pin, or the resident"
              >
                <DynamicIcon name="pin" strokeWidth={2.0} />
              </button>
              <button
                className={`${providedButtonClass} h-full flex items-center px-4`}
                onClick={() => setShowClip(true)}
                disabled={!clipUrl}
                title={
                  clipUrl ? "Play emergency clip" : "No clip for this request"
                }
              >
                <DynamicIcon name="video" strokeWidth={2.0} />
              </button>
            </div>

            <div className={`${screenContentWindowClass} h-full`}>
              <EmergencyDetails
                key={selectedId ?? "none"}
                selectedId={selectedId}
                summary={summary}
                loading={summaryLoading}
              />

              <div
                className={`${callButtonsColClass} ${selectedId !== null ? "" : "hidden"}`}
              >
                <button
                  className={cancelButtonClass}
                  onClick={() => setSelectedId(null)}
                >
                  Cancel
                </button>
                <button
                  className={acceptButtonClass}
                  disabled={!canAct || isPending}
                  onClick={() => {
                    if (selectedId === null) return;
                    if (selectedRow?.status === "pending")
                      handleAccept(selectedId);
                    else if (selectedRow?.status === "active")
                      handleJoin(selectedId);
                  }}
                >
                  {isPending ? "Working..." : actionLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

            {showClip && clipUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Emergency clip"
          onClick={() => setShowClip(false)}
          className="fixed inset-0 z-[2000] flex items-center justify-center bg-transparent p-6"
        >
          <div
            className="relative w-full max-w-3xl rounded-2xl border border-zinc-200 bg-white p-4 shadow-[0_20px_50px_rgba(0,0,0,0.25)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-700">Emergency clip</p>
              <button
                type="button"
                onClick={() => setShowClip(false)}
                className="rounded-md px-3 py-1 text-sm font-semibold text-gray-500 hover:bg-gray-200 hover:text-gray-800"
              >
                Close
              </button>
            </div>
            <video
              src={clipUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}