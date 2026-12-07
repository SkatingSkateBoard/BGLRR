"use client";

import { useState, useEffect, useRef, useMemo, type WheelEvent } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { createClient } from "@/utils/supabase/client";

type TranscriptTurn = { role: string; text: string; start: number; end: number };

type EmergencyResultRow = {
  id: number;
  resident_id: number;
  emergency_req_id: number;
  operator_notes: string | null;
  responder_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  audio_path: string | null;
  summary: string | null;
  call_transcript: TranscriptTurn[] | null;
  tbl_emergency_req: {
    status: string | null;
    created_at: string | null;
    updated_at: string | null;
  } | null;
};

type Tab = "All" | "Resolved" | "Cancelled";
type DetailTab = "General" | "Timeline" | "Map";
type SortKey = "newest" | "oldest";

const TABS: Tab[] = ["All", "Resolved", "Cancelled"];
const DETAIL_TABS: DetailTab[] = ["General", "Timeline", "Map"];
const SORTS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
];
const COLS = "grid grid-cols-[0.8fr_1fr_1.5fr_1.5fr] gap-4";
const CARD = "flex flex-col bg-white border-2 border-gray-200 p-5 rounded-sm min-h-0";
const SUB_CARD = "flex flex-col gap-1 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 text-gray-500";
// Scrolls without the classic scrollbar (and its arrow buttons)
const SCROLL = "overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
const TZ = "Asia/Manila";

const isCancelled = (r: EmergencyResultRow) => r.tbl_emergency_req?.status === "cancelled";

const formatTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, "0")}`;

const formatDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-PH", { timeZone: TZ, year: "numeric", month: "short", day: "numeric" })
    : "—";

const formatDateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-PH", {
        timeZone: TZ,
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : "—";

const formatClock = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true })
    : "—";

const addSeconds = (iso: string | null | undefined, sec: number) =>
  iso ? new Date(new Date(iso).getTime() + sec * 1000).toISOString() : null;

export function HistoryPage() {
  const [supabase] = useState(createClient);
  const [records, setRecords] = useState<EmergencyResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("All");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(8);
  const [signedAudioUrl, setSignedAudioUrl] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EmergencyResultRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(0);

  // LOAD DATA
  useEffect(() => {
    supabase
      .from("tbl_emergency_result")
      .select(
        "id, resident_id, emergency_req_id, operator_notes, responder_notes, resolved_by, resolved_at, audio_path, summary, call_transcript, tbl_emergency_req ( status, created_at, updated_at )"
      )
      .order("id", { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error("Error fetching tbl_emergency_result:", error.message);
        else setRecords((data ?? []) as unknown as EmergencyResultRow[]);
        setLoading(false);
      });
  }, [supabase]);

  // FILTER + SORT
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = records.filter((r) => {
      if (tab === "Resolved" && (!r.resolved_at || isCancelled(r))) return false;
      if (tab === "Cancelled" && !isCancelled(r)) return false;
      if (!q) return true;
      return [r.id, r.emergency_req_id, r.resident_id, r.summary, r.resolved_by].some(
        (v) => v != null && String(v).toLowerCase().includes(q)
      );
    });

    const sorted = [...rows];
    if (sortBy === "oldest") sorted.sort((a, b) => a.id - b.id);
    else sorted.sort((a, b) => b.id - a.id);

    return sorted;
  }, [records, query, tab, sortBy]);

  // PAGINATE
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pageItems = filtered.slice((page - 1) * perPage, page * perPage);
  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;
  const turns = selected?.call_transcript ?? [];

  useEffect(() => setPage(1), [query, tab, sortBy]);
  useEffect(() => setPage((p) => Math.min(p, totalPages)), [totalPages]);

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  // DELETE (cancelled records only, confirmed through the modal)
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    const { error } = await supabase
      .from("tbl_emergency_result")
      .delete()
      .eq("id", pendingDelete.id);
    setDeleting(false);

    if (error) {
      console.error("Could not delete the record:", error.message);
      return;
    }
    setRecords((prev) => prev.filter((r) => r.id !== pendingDelete.id));
    setSelectedId(null);
    setPendingDelete(null);
  };

  // Fit as many rows as the list height allows
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => {
      const first = el.children[0] as HTMLElement | undefined;
      const second = el.children[1] as HTMLElement | undefined;
      if (!first) return;
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0;
      const pitch = second ? second.offsetTop - first.offsetTop : first.offsetHeight + gap;
      setPerPage(Math.max(1, Math.floor((el.clientHeight + gap) / pitch)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageItems.length]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [page]);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const now = Date.now();
    if (now - lastTurn.current < 400) return;
    const atTop = el.scrollTop <= 0;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    if (e.deltaY > 0 && atBottom) {
      lastTurn.current = now;
      turnPage(1);
    } else if (e.deltaY < 0 && atTop) {
      lastTurn.current = now;
      turnPage(-1);
    }
  };

  // SIGNED AUDIO URL
  useEffect(() => {
    setSignedAudioUrl(null);
    const path = selected?.audio_path;
    if (!path) return;
    let active = true;
    const cleanPath = path.replace(/^\/+/, "").replace(/^call-recordings\//, "");
    supabase.storage
      .from("call-recordings")
      .createSignedUrl(cleanPath, 3600)
      .then(({ data }) => {
        if (active) setSignedAudioUrl(data?.signedUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [supabase, selected?.id, selected?.audio_path]);

  return (
    <div className="grid grid-cols-3 h-full w-full p-6 gap-7 min-h-0">
      {/* LEFT: LIST */}
      <div className="col-span-3 xl:col-span-2 grid grid-rows-[auto_auto_minmax(0,1fr)] gap-1 min-h-0">
        <div className={`${CARD} flex-row items-center gap-2`}>
          <DynamicIcon name="info" className="text-gray-400 p-1" strokeWidth={2.2} />
          <p className="text-gray-400">All records of emergencies are displayed here.</p>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Request ID, officer..."
            className="ml-auto bg-gray-100 p-2 px-4 rounded-md lg:w-[300px] w-[120px] text-gray-700 placeholder:text-gray-400 outline-none"
          />
        </div>

        <div className="flex flex-row w-full py-2 items-center gap-3 px-3">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2 rounded-md cursor-pointer ${
                tab === t
                  ? "text-indigo-700 bg-indigo-100 font-semibold hover:bg-indigo-200"
                  : "text-gray-500 hover:bg-gray-200"
              }`}
            >
              {t}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2">
            <p className="text-gray-500">
              Page {page} of {totalPages}
            </p>
            <SortMenu value={sortBy} onChange={setSortBy} />
          </div>
        </div>

        <div className={`${CARD} flex-1`}>
          <div className={`${COLS} h-10 items-center text-gray-400 border-b-2 border-gray-100 shrink-0`}>
            {/* do NOT change the grid-col sizes (formatting reason) ^^^ */}
            <p>Date</p>
            <p>Log ID / Req ID</p>
            <p>Incident Summary</p>
            <p>Resolved by</p>
          </div>

          <div
            ref={listRef}
            onWheel={handleWheel}
            className={`${SCROLL} flex flex-col w-[calc(100%+47px)] -ml-[30px] pl-[27px] pr-5 divide-y divide-gray-200 min-h-0 flex-1`}
          >
            {loading && <p className="py-16 text-center text-gray-400">Loading emergency history...</p>}
            {!loading && pageItems.length === 0 && (
              <p className="py-16 text-center text-gray-400">No records found.</p>
            )}
            {pageItems.map((row) => (
              <HistoryItem
                key={row.id}
                row={row}
                isSelected={selected?.id === row.id}
                onSelect={setSelectedId}
              />
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT: TRANSCRIPT + DETAILS */}
      <div className="hidden xl:grid grid-rows-[minmax(0,2.25fr)_minmax(0,3fr)] gap-7 min-h-0">
        {selected ? (
          <>
            <div className={CARD}>
              <p className="flex items-center gap-2 font-bold text-indigo-900 mb-3">
                <DynamicIcon name="phone-call" size={20} strokeWidth={1.8} />
                Call Transcript ({turns.length} turns)
              </p>
              {signedAudioUrl && (
                <audio controls preload="none" src={signedAudioUrl} className="w-full h-8 mb-3" />
              )}
              <div className={`${SCROLL} flex flex-col gap-2.5 min-h-0 flex-1`}>
                {turns.map((turn, i) => {
                  const isOperator = turn.role === "Operator";
                  return (
                    <div key={i} className={`flex flex-col ${isOperator ? "items-end" : "items-start"}`}>
                      <p className="text-[10px] text-gray-400 px-1 mb-0.5">
                        {turn.role} • {formatTime(turn.start)}
                      </p>
                      <p
                        className={`rounded-lg px-3 py-2 text-xs max-w-[85%] ${
                          isOperator
                            ? "bg-indigo-900 text-white"
                            : "bg-white border border-slate-200 text-gray-700"
                        }`}
                      >
                        {turn.text}
                      </p>
                    </div>
                  );
                })}
                {turns.length === 0 && <p className="text-gray-400">No transcript available.</p>}
              </div>
            </div>

            <div className={`${CARD} overflow-hidden`}>
              <HistoryDetails
                key={selected.id}
                row={selected}
                onRequestDelete={() => setPendingDelete(selected)}
              />
            </div>
          </>
        ) : (
          <div className={`${CARD} items-center justify-center text-gray-400`}>
            Select a history item to see its details.
          </div>
        )}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          busy={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

function ConfirmDialog({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="bg-white rounded-lg shadow-xl w-96 p-6 flex flex-col gap-4">
        <div className="flex items-center gap-2 text-red-600 font-bold">
          <DynamicIcon name="trash-2" size={20} strokeWidth={2} />
          Delete record
        </div>
        <p className="text-sm text-gray-600">
          This permanently deletes the record. This action cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 rounded-md text-sm text-gray-600 hover:bg-gray-100 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className="px-4 py-2 rounded-md text-sm font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer disabled:opacity-50"
          >
            {busy ? "Deleting..." : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SortMenu({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (v: SortKey) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Sort records"
        className="p-1.5 rounded-md text-gray-500 hover:bg-gray-200 hover:text-gray-700 cursor-pointer"
      >
        <DynamicIcon name="list-filter" size={18} strokeWidth={2.2} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-2 w-44 z-50 bg-white border border-gray-200 rounded-lg shadow-lg p-1">
            <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-400">
              Sort by
            </p>
            {SORTS.map((s) => (
              <button
                key={s.key}
                onClick={() => {
                  onChange(s.key);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-sm text-left cursor-pointer ${
                  value === s.key
                    ? "bg-indigo-100 text-indigo-700 font-semibold"
                    : "text-gray-600 hover:bg-indigo-50"
                }`}
              >
                {s.label}
                {value === s.key && <DynamicIcon name="check" size={16} strokeWidth={2.2} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function HistoryItem({
  row,
  isSelected,
  onSelect,
}: {
  row: EmergencyResultRow;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) {
  const firstLine = row.summary?.split("\n")[0].replace("INCIDENT:", "").trim() || "Pending summary";
  const dateValue = isCancelled(row) ? row.tbl_emergency_req?.updated_at : row.resolved_at;

  return (
    <button
      onClick={() => onSelect(row.id)}
      className={`${COLS} items-center py-3 shrink-0 w-full text-left text-gray-600 cursor-pointer hover:bg-gray-50 ${
        isSelected
          ? "relative bg-indigo-50 before:content-[''] before:absolute before:inset-y-0 before:-left-[19px] before:w-[5px] before:bg-indigo-700"
          : ""
      }`}
    >
      <p className="whitespace-nowrap">{formatDate(dateValue)}</p>
      <div className="flex flex-col min-w-0">
        <p className="truncate">#{row.id}</p>
        <p className="truncate text-gray-400">Req #{row.emergency_req_id}</p>
      </div>
      <div className="flex flex-col min-w-0">
        <p className="truncate font-semibold text-gray-700">{firstLine}</p>
        <p className="truncate text-gray-400">{row.operator_notes || `Resident #${row.resident_id}`}</p>
      </div>
      <div className="flex flex-col min-w-0">
        <p className="truncate">{row.resolved_by || "Unassigned"}</p>
        <p className="truncate text-gray-400">Ref #{row.id}</p>
      </div>
    </button>
  );
}

function HistoryDetails({
  row,
  onRequestDelete,
}: {
  row: EmergencyResultRow;
  onRequestDelete: () => void;
}) {
  const [tab, setTab] = useState<DetailTab>("General");
  const turns = row.call_transcript ?? [];
  const last = turns.at(-1);
  const created = row.tbl_emergency_req?.created_at;
  const callEnded = last ? addSeconds(created, last.end) : null;

  return (
    <div className="w-full h-full min-h-0 flex flex-col gap-3">
      <div className="flex flex-row items-center gap-4 shrink-0">
        {DETAIL_TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`cursor-pointer border-b-2 ${
              tab === t
                ? "text-indigo-900 border-indigo-900"
                : "text-gray-300 border-transparent hover:text-gray-500"
            }`}
          >
            {t}
          </button>
        ))}
        {isCancelled(row) && (
          <button
            onClick={onRequestDelete}
            className="ml-auto flex items-center gap-1.5 px-3 py-1 rounded-md text-sm text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <DynamicIcon name="trash-2" size={16} strokeWidth={2} />
            Delete
          </button>
        )}
      </div>

      <div className="flex flex-row items-center gap-4 mt-1 shrink-0">
        <DynamicIcon name="file-text" size={24} className="text-indigo-900" strokeWidth={1.8} />
        <p className="font-bold text-indigo-900">Incident Log</p>
        <p className="rounded-lg bg-indigo-900 px-4 py-0.5 text-white font-medium">
          Req #{row.emergency_req_id}
        </p>
      </div>

      <div className="flex flex-col gap-2 text-[14px] text-gray-700 shrink-0">
        <p><span className="font-semibold text-indigo-950">Resident</span>: #{row.resident_id}</p>
        <p><span className="font-semibold text-indigo-950">Resolved by</span>: {row.resolved_by || "Unassigned"}</p>
      </div>

      <hr className="border-gray-200 border-t my-4 shrink-0" />

      <div className={`${SCROLL} flex flex-col gap-3 flex-1 min-h-0`}>
        {tab === "General" && (
          <>
            <div className={SUB_CARD}>
              <div className="flex flex-row items-center gap-2 text-indigo-950 font-medium">
                <DynamicIcon name="sparkles" size={20} strokeWidth={1.6} />
                <p>AI Summarized Incident Log</p>
              </div>
              <pre className="whitespace-pre-wrap font-sans">{row.summary || "No summary available."}</pre>
            </div>
            <div className={SUB_CARD}>
              <div className="flex flex-row items-center gap-2 text-indigo-950 font-medium">
                <DynamicIcon name="notebook-pen" size={20} strokeWidth={1.6} />
                <p>Responder Notes</p>
              </div>
              <p>{row.responder_notes || "No notes written."}</p>
            </div>
            <div className={SUB_CARD}>
              <div className="flex flex-row items-center gap-2 text-indigo-950 font-medium">
                <DynamicIcon name="notebook-pen" size={20} strokeWidth={1.6} />
                <p>Operator Notes</p>
              </div>
              <p>{row.operator_notes || "No notes written."}</p>
            </div>
          </>
        )}

        {tab === "Timeline" && (
          <div className="flex flex-col gap-3">
            <p>
              <span className="font-semibold text-indigo-950">Call started</span>: {formatClock(created)}
            </p>
            <p>
              <span className="font-semibold text-indigo-950">Call ended</span>: {formatDateTime(callEnded)}
            </p>
            <p>
              <span className="font-semibold text-indigo-950">Resolved at</span>:{" "}
              {row.resolved_at ? formatDateTime(row.resolved_at) : "Not resolved"}
            </p>
          </div>
        )}

        {tab === "Map" && <p className="text-gray-400">Map content here.</p>}
      </div>
    </div>
  );
}