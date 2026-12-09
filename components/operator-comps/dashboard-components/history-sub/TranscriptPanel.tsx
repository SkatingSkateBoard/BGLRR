import { useState } from "react";
import { DynamicIcon } from "lucide-react/dynamic";
import { type TranscriptTurn, CARD, SCROLL, formatTime } from "./history-types";

export function TranscriptPanel({
  turns,
  audioUrl,
  onSaveTurn,
}: {
  turns: TranscriptTurn[];
  audioUrl: string | null;
  onSaveTurn: (index: number, text: string) => Promise<void>;
}) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = (index: number) => {
    setEditingIndex(index);
    setDraft(turns[index].text);
    setError(null);
  };

  const cancelEdit = () => {
    setEditingIndex(null);
    setError(null);
  };

  const saveEdit = async () => {
    if (editingIndex === null) return;
    const text = draft.trim();

    if (!text) {
      setError("The turn can't be empty.");
      return;
    }
    if (text === turns[editingIndex].text) {
      cancelEdit();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSaveTurn(editingIndex, text);
      setEditingIndex(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save this turn.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={CARD}>
      <p className="flex items-center gap-2 font-bold text-indigo-900 mb-3">
        <DynamicIcon name="phone-call" size={20} strokeWidth={1.8} />
        Call Transcript ({turns.length} turns)
      </p>

      {audioUrl && <audio controls preload="none" src={audioUrl} className="w-full h-8 mb-3" />}

      <div className={`${SCROLL} flex flex-col gap-2.5 min-h-0 flex-1`}>
        {turns.map((turn, i) => {
          const isOperator = turn.role === "Operator";
          const isEditing = editingIndex === i;

          return (
            <div key={i} className={`flex flex-col ${isOperator ? "items-end" : "items-start"}`}>
              <p className="text-[10px] text-gray-400 px-1 mb-0.5">
                {turn.role} • {formatTime(turn.start)}
                {turn.edited && <span className="ml-1 italic">(edited)</span>}
              </p>

              {isEditing ? (
                <div className="w-full max-w-[85%] flex flex-col gap-1.5">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") cancelEdit();
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) saveEdit();
                    }}
                    rows={3}
                    disabled={saving}
                    autoFocus
                    className="w-full resize-none rounded-lg bg-gray-100 p-2.5 text-xs text-gray-900 border-2 border-gray-200 outline-none focus:border-indigo-400"
                  />
                  {error && <p className="text-[11px] text-red-600">{error}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEdit}
                      disabled={saving}
                      className="px-3 py-1 rounded-md text-xs text-gray-600 bg-gray-200 hover:bg-gray-300 cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveEdit}
                      disabled={saving}
                      className="px-3 py-1 rounded-md text-xs font-semibold text-white bg-indigo-800 hover:bg-indigo-900 cursor-pointer disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => startEdit(i)}
                  disabled={editingIndex !== null}
                  title={turn.original_text ? `Original: ${turn.original_text}` : "Click to edit"}
                  className={`rounded-lg px-3 py-2 text-xs max-w-[85%] text-left cursor-pointer disabled:cursor-default ${
                    isOperator
                      ? "bg-indigo-900 text-white hover:bg-indigo-800"
                      : "bg-white border border-slate-200 text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {turn.text}
                </button>
              )}
            </div>
          );
        })}

        {turns.length === 0 && <p className="text-gray-400">No transcript available.</p>}
      </div>
    </div>
  );
}