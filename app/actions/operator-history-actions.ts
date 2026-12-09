"use server";

// =============================================================================
// OPERATOR
// Write actions for emergency records. Only operator screens should import this.
// Residents must never import this file. Access is enforced by RLS on
// tbl_emergency_result, which must restrict UPDATE to operator roles.
// =============================================================================

import { createClient } from "@/utils/supabase/server";
import type { NoteField, TranscriptTurn } from "@/components/operator-comps/dashboard-components/history-sub/history-types";

const TABLE = "tbl_emergency_result";

/**
 * Replaces the text of one transcript turn. Role and timing are never changed,
 * so audio sync stays intact. Before writing, it re-reads the stored transcript
 * and rejects the save if that turn changed since the operator loaded it.
 */
export async function saveTranscriptTurn(
  recordId: number,
  loadedTurns: TranscriptTurn[],
  index: number,
  newText: string,
): Promise<TranscriptTurn[]> {
  const supabase = await createClient();
  const loadedTurn = loadedTurns[index];

  const { data: fresh, error: readError } = await supabase
    .from(TABLE)
    .select("call_transcript")
    .eq("id", recordId)
    .single();

  if (readError) throw new Error(readError.message);

  const current = (fresh?.call_transcript ?? []) as TranscriptTurn[];

  if (!loadedTurn || JSON.stringify(current[index]) !== JSON.stringify(loadedTurn)) {
    throw new Error("This turn was changed by someone else. Reload the record and try again.");
  }

  const now = new Date().toISOString();
  const updated = current.map((turn, i) =>
    i === index
      ? {
          ...turn,
          text: newText,
          edited: true,
          original_text: turn.original_text ?? turn.text,
          edited_at: now,
        }
      : turn,
  );

  const { error } = await supabase
    .from(TABLE)
    .update({ call_transcript: updated })
    .eq("id", recordId);

  if (error) throw new Error(error.message);

  return updated;
}

/** Saves an operator or responder note. Empty input is stored as null. */
export async function saveNote(
  recordId: number,
  field: NoteField,
  value: string,
): Promise<string | null> {
  const supabase = await createClient();
  const cleaned = value.trim() || null;

  const { error } = await supabase
    .from(TABLE)
    .update({ [field]: cleaned })
    .eq("id", recordId);

  if (error) throw new Error(error.message);

  return cleaned;
}