import { useState } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import {
  type DetailTab,
  type EmergencyResultRow,
  type NoteField,
  DETAIL_TABS,
  SCROLL,
  SUB_CARD,
  formatClock,
  formatDateTime,
  isCancelled,
  operatorName,
  residentName,
  resolverName,
} from "./history-types";

export function HistoryDetails({
  row,
  onRequestDelete,
  onSaveNote,
}: {
  row: EmergencyResultRow;
  onRequestDelete: () => void;
  onSaveNote: (field: NoteField, value: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<DetailTab>("General");
  const created = row.tbl_emergency_req?.created_at;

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
        <p><span className="font-semibold text-indigo-950">Resident</span>: {residentName(row)}</p>
        <p><span className="font-semibold text-indigo-950">Operator</span>: {operatorName(row)}</p>
        <p><span className="font-semibold text-indigo-950">Responder</span>: {resolverName(row)}</p>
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

            <NoteCard
              iconName="notebook-pen"
              title="Responder Notes"
              value={row.responder_notes}
              onSave={(v) => onSaveNote("responder_notes", v)}
            />
            <NoteCard
              iconName="notebook-pen"
              title="Operator Notes"
              value={row.operator_notes}
              onSave={(v) => onSaveNote("operator_notes", v)}
            />
          </>
        )}

        {tab === "Timeline" && (
          <div className="flex flex-col gap-3">
            <p>
              <span className="font-semibold text-indigo-950">Call started</span>: {formatClock(created)}
            </p>
            <p>
              <span className="font-semibold text-indigo-950">Call ended</span>:{" "}
                {formatClock(row.resolved_at ?? row.cancelled_at) || "Not ended"}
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

function NoteCard({
  iconName,
  title,
  value,
  onSave,
}: {
  iconName: "notebook-pen" | "sparkles";
  title: string;
  value: string | null;
  onSave: (value: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setDraft(value ?? "");
    setError(null);
    setEditing(true);
  };

  const cancel = () => {
    setEditing(false);
    setError(null);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(draft);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the note.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={SUB_CARD}>
      <div className="flex flex-row items-center justify-between gap-2 text-indigo-950 font-medium">
        <div className="flex flex-row items-center gap-2">
          <DynamicIcon name={iconName} size={20} strokeWidth={1.6} />
          <p>{title}</p>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={startEdit}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-indigo-700 hover:bg-indigo-100 cursor-pointer"
          >
            <DynamicIcon name="pencil-line" size={14} strokeWidth={2} />
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            disabled={saving}
            placeholder={`Write ${title.toLowerCase()}...`}
            className="w-full resize-none rounded-lg bg-white p-3 text-gray-900 border-2 border-gray-200 outline-none focus:border-indigo-400"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="px-3 py-1.5 rounded-md text-sm text-gray-600 hover:bg-gray-200 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="px-3 py-1.5 rounded-md text-sm font-semibold text-white bg-indigo-800 hover:bg-indigo-900 cursor-pointer disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap">{value || "No notes written."}</p>
      )}
    </div>
  );
}