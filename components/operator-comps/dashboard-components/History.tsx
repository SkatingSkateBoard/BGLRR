"use client";

import { useState, useEffect, useRef, useMemo, type WheelEvent } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { createClient } from "@/utils/supabase/client";
import { saveNote, saveTranscriptTurn } from "@/app/actions/operator-history-actions";
import {
  type EmergencyResultRow,
  type NoteField,
  type Tab,
  type SortKey,
  TABS,
  CARD,
  LIST_CARD,
  COLS,
  SCROLL,
  isCancelled,
  recordDate,
  resolverName,
  operatorName,
  residentName,
} from "./history-sub/history-types";
import { HistoryItem } from "./history-sub/HistoryItem";
import { HistoryDetails } from "./history-sub/HistoryDetails";
import { TranscriptPanel } from "./history-sub/TranscriptPanel";
import { ConfirmDialog } from "./history-sub/ConfirmDialog";
import { SortMenu } from "./history-sub/SortMenu";

const RECORD_SELECT =
  "id, resident_id, emergency_req_id, operator_notes, responder_notes, resolved_by, resolved_at, cancelled_at, audio_path, summary, call_transcript, tbl_emergency_req ( status, created_at, updated_at, operator:tbl_operator!operator_id ( first_name, middle_name, surname ) ), responder:tbl_responder!resolved_by ( first_name, middle_name, surname ), resident:tbl_resident!resident_id ( first_name, middle_name, last_name, suffix )";

const PER_PAGE_DEFAULT = 8;
const WHEEL_COOLDOWN_MS = 400;
const AUDIO_URL_TTL_SEC = 3600;

// Filters and sorts the records for the list view.
// A call is finished once it is resolved or cancelled. Live or unfinished calls stay out of History.
const isFinished = (r: EmergencyResultRow) => Boolean(r.resolved_at || r.cancelled_at);

// Filters and sorts the records for the list view.
function applyFilterAndSort(
  records: EmergencyResultRow[],
  query: string,
  tab: Tab,
  sortBy: SortKey,
): EmergencyResultRow[] {
  const q = query.trim().toLowerCase();

  const rows = records.filter((r) => {
    if (!isFinished(r)) return false;
    if (tab === "Resolved" && (!r.resolved_at || isCancelled(r))) return false;
    if (tab === "Cancelled" && !isCancelled(r)) return false;
    if (!q) return true;
    return [r.id, r.emergency_req_id, r.summary, resolverName(r), operatorName(r), residentName(r)].some(
      (v) => v != null && String(v).toLowerCase().includes(q),
    );
  });

  const time = (r: EmergencyResultRow) => new Date(recordDate(r) ?? 0).getTime();
  const sorted = [...rows];

  switch (sortBy) {
    case "latest":
      sorted.sort((a, b) => time(b) - time(a));
      break;
    case "oldest":
      sorted.sort((a, b) => time(a) - time(b));
      break;
    case "logAsc":
      sorted.sort((a, b) => a.id - b.id);
      break;
    default:
      sorted.sort((a, b) => b.id - a.id);
  }

  return sorted;
}

// Strips the storage prefix so createSignedUrl gets a bucket-relative path.
function cleanAudioPath(path: string) {
  return path.replace(/^\/+/, "").replace(/^call-recordings\//, "");
}

export function HistoryPage() {
  const [supabase] = useState(createClient);
  const [records, setRecords] = useState<EmergencyResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>("All");
  const [sortBy, setSortBy] = useState<SortKey>("latest");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(PER_PAGE_DEFAULT);
  const [signedAudioUrl, setSignedAudioUrl] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<EmergencyResultRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const lastTurn = useRef(0);

  // LOAD DATA
  useEffect(() => {
    supabase
      .from("tbl_emergency_result")
      .select(RECORD_SELECT)
      .order("id", { ascending: false })
      .then(({ data, error }) => {
        if (error) console.error("Error fetching tbl_emergency_result:", error.message);
        else setRecords((data ?? []) as unknown as EmergencyResultRow[]);
        setLoading(false);
      });
  }, [supabase]);

  // FILTER + SORT
  const filtered = useMemo(
    () => applyFilterAndSort(records, query, tab, sortBy),
    [records, query, tab, sortBy],
  );

  // PAGINATE
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pageItems = filtered.slice((page - 1) * perPage, page * perPage);
  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => setPage(1), [query, tab, sortBy]);
  useEffect(() => setPage((p) => Math.min(p, totalPages)), [totalPages]);

  const turnPage = (direction: 1 | -1) =>
    setPage((p) => Math.min(totalPages, Math.max(1, p + direction)));

  // Local update after a successful save, so the panels show new values immediately
  const patchRecord = (id: number, patch: Partial<EmergencyResultRow>) =>
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  // SAVE (server actions, no client passed)
  const handleSaveTurn = async (index: number, text: string) => {
    if (!selected) return;
    const updated = await saveTranscriptTurn(
      selected.id,
      selected.call_transcript ?? [],
      index,
      text,
    );
    patchRecord(selected.id, { call_transcript: updated });
  };

  const handleSaveNote = async (field: NoteField, value: string) => {
    if (!selected) return;
    const cleaned = await saveNote(selected.id, field, value);
    patchRecord(
      selected.id,
      field === "operator_notes" ? { operator_notes: cleaned } : { responder_notes: cleaned },
    );
  };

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
    if (now - lastTurn.current < WHEEL_COOLDOWN_MS) return;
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
    supabase.storage
      .from("call-recordings")
      .createSignedUrl(cleanAudioPath(path), AUDIO_URL_TTL_SEC)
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

        <div className={LIST_CARD}>
          <div className={`${COLS} h-11 px-5 text-sm text-gray-400 border-b border-gray-200 shrink-0`}>
            <p>Date</p>
            <p>Log ID / Req ID</p>
            <p>Incident Summary</p>
            <p className="text-right">Resolved by</p>
          </div>

          <div
            ref={listRef}
            onWheel={handleWheel}
            className={`${SCROLL} flex flex-col divide-y divide-gray-200 min-h-0 flex-1`}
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
            <TranscriptPanel
              key={selected.id}
              turns={selected.call_transcript ?? []}
              audioUrl={signedAudioUrl}
              onSaveTurn={handleSaveTurn}
            />

            <div className={`${CARD} overflow-hidden`}>
              <HistoryDetails
                key={selected.id}
                row={selected}
                onRequestDelete={() => setPendingDelete(selected)}
                onSaveNote={handleSaveNote}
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