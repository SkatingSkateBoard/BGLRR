export type TranscriptTurn = {
  role: string;
  text: string;
  start: number;
  end: number;
  edited?: boolean;
  original_text?: string;
  edited_at?: string;
};

export type PersonName = {
  first_name: string | null;
  middle_name: string | null;
  surname?: string | null;
  last_name?: string | null;
  suffix?: string | null;
};

export type EmergencyResultRow = {
  id: number;
  resident_id: number;
  emergency_req_id: number;
  operator_notes: string | null;
  responder_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  cancelled_at: string | null;
  audio_path: string | null;
  summary: string | null;
  call_transcript: TranscriptTurn[] | null;
  tbl_emergency_req: {
    status: string | null;
    created_at: string | null;
    updated_at: string | null;
    operator: PersonName | null;
  } | null;
  responder: PersonName | null;
  resident: PersonName | null;
};

export type NoteField = "operator_notes" | "responder_notes";

export type Tab = "All" | "Resolved" | "Cancelled";
export type DetailTab = "General" | "Timeline" | "Map";
export type SortKey = "latest" | "oldest" | "logAsc" | "logDesc";

export const TABS: Tab[] = ["All", "Resolved", "Cancelled"];
export const DETAIL_TABS: DetailTab[] = ["General", "Timeline", "Map"];
export const SORTS: { key: SortKey; label: string }[] = [
  { key: "latest", label: "Latest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "logDesc", label: "Log ID descending" },
  { key: "logAsc", label: "Log ID ascending" },
];

export const COLS =
  "grid grid-cols-[0.9fr_0.9fr_1.6fr_1.2fr] gap-4 items-center";
export const CARD =
  "flex flex-col bg-white border-2 border-gray-200 p-3 rounded-sm min-h-0";
export const LIST_CARD =
  "flex flex-col flex-1 min-h-0 bg-white border-2 border-gray-200 rounded-sm overflow-hidden";
export const SUB_CARD =
  "flex flex-col gap-1 rounded-lg border border-indigo-100 bg-indigo-50/60 p-4 text-gray-500";
// Visible but slim scrollbar with an indigo thumb, no arrow buttons.
// It only shows when the content actually overflows.
export const SCROLL =
  "overflow-y-auto [scrollbar-width:thin] [scrollbar-color:#a5b4fc_transparent] " +
  "[&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent " +
  "[&::-webkit-scrollbar-thumb]:bg-indigo-300 [&::-webkit-scrollbar-thumb]:rounded-full " +
  "[&::-webkit-scrollbar-thumb:hover]:bg-indigo-400 [&::-webkit-scrollbar-button]:hidden";
export const TZ = "Asia/Manila";

export const isCancelled = (r: EmergencyResultRow) =>
  r.tbl_emergency_req?.status === "cancelled";

export const recordDate = (r: EmergencyResultRow) =>
  (isCancelled(r) ? r.cancelled_at : r.resolved_at) ?? null;

const joinName = (...parts: (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" ") || "—";

export const resolverName = (r: EmergencyResultRow) => {
  const p = r.responder;
  return p ? joinName(p.first_name, p.middle_name, p.surname) : "Unassigned";
};

export const operatorName = (r: EmergencyResultRow) => {
  const p = r.tbl_emergency_req?.operator;
  return p ? joinName(p.first_name, p.middle_name, p.surname) : "Unassigned";
};

export const residentName = (r: EmergencyResultRow) => {
  const p = r.resident;
  return p
    ? joinName(p.first_name, p.middle_name, p.last_name, p.suffix)
    : `Resident #${r.resident_id}`;
};

export const formatTime = (sec: number) =>
  `${Math.floor(sec / 60)}:${Math.floor(sec % 60)
    .toString()
    .padStart(2, "0")}`;

export const formatDate = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("en-PH", {
        timeZone: TZ,
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";

export const formatDateTime = (iso: string | null | undefined) =>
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

export const formatClock = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-PH", {
        timeZone: TZ,
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      })
    : "—";
