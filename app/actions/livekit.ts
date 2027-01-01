"use server";

import { LiveKitAPI } from "livekit-server-sdk";
import { createClient as createServerSideClient } from "@/utils/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { notifyResponders } from "@/app/actions/notify";
import { after } from "next/server";

type Utterance = {
  channel?: number;
  transcript: string;
  start: number;
  end: number;
};

type TranscriptLine = {
  role: string;
  text: string;
};

type ActionResult = { success: true } | { success: false; error: string };

const UNAUTHORIZED: ActionResult = { success: false, error: "Unauthorized" };
const OPERATOR_NOTES_MAX_LENGTH = 5000;
const DEEPGRAM_MODEL = "nova-3";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

// Tagalog / Taglish emergency terms and Quezon City / Metro Manila landmarks, sent to Deepgram as keyterms.
const DEEPGRAM_KEYTERMS = [
  // Tagalog / Taglish emergency terms
  "rinig",
  "saklolo",
  "sunog",
  "ambulansya",
  "barangay",
  "aksidente",
  "baha",
  // Quezon City / Metro Manila landmarks & districts
  "Quezon City",
  "Commonwealth",
  "Novaliches",
  "Cubao",
  "Fairview",
  "EDSA",
  "Katipunan",
  "Batasan",
];

const SUMMARY_INSTRUCTIONS = `Summarize this Taglish emergency call transcript into a clean, minimalist incident report for rapid response dispatchers.

Rules:
- Understand Tagalog, English, and Taglish slang or minor speech-to-text typos.
- Only include facts stated in the call. Write "Not specified" or "None" if missing—never guess.
- Plain text only (no markdown bolding, asterisks, or extra intro/outro text).
- If there is no text or any given just say "No speech detected to summarize."

Output in this exact 4-line format:

INCIDENT: [Fire | Medical | Vehicular Accident | Crime/Disturbance | Flood/Rescue | Other] - [LOW | MEDIUM | HIGH | CRITICAL]
LOCATION: [Exact street, barangay, or landmark mentioned, or "Not specified"]
SITUATION: [1-2 short, clear sentences on what happened and any injuries/trapped persons]
ACTION: [Responders dispatched/needed and instructions given by Operator]

Transcript:`;

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

// Returns true when a user is signed in.
// TODO (required before going live): check that the signed-in user is the operator for this request, not just any signed-in user.
async function isSignedIn(): Promise<boolean> {
  const supabase = await createServerSideClient();
  const { data: { user } } = await supabase.auth.getUser();
  return Boolean(user);
}

function roomNameFor(requestId: number) {
  return `emergency-${requestId}`;
}

function cleanNotes(notes: string, fallback = "") {
  return notes.trim().slice(0, OPERATOR_NOTES_MAX_LENGTH) || fallback;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) return String((err as { message: unknown }).message);
  return String(err);
}

async function fetchOperatorNotes(requestId: number): Promise<string | undefined> {
  const { data } = await getAdminClient()
    .from("tbl_emergency_result")
    .select("operator_notes")
    .eq("emergency_req_id", requestId)
    .maybeSingle();
  return data?.operator_notes ?? undefined;
}

async function transcribeWithDeepgram(audio: ArrayBuffer, contentType: string): Promise<Utterance[]> {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) throw new Error("DEEPGRAM_API_KEY is not set");

  const params = new URLSearchParams([
    ["model", DEEPGRAM_MODEL],
    ["language", "multi"],
    ["language_hint", "tl"],
    ["language_hint", "en"],
    ["multichannel", "true"],
    ["smart_format", "true"],
    ["utterances", "true"],
    ["utt_split", "1.2"],
    ...DEEPGRAM_KEYTERMS.map((term): [string, string] => ["keyterm", term]),
  ]);

  const res = await fetch(`https://api.deepgram.com/v1/listen?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": contentType,
    },
    body: new Uint8Array(audio),
  });

  if (!res.ok) {
    throw new Error(`Deepgram ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  const utterances: Utterance[] = json.results?.utterances ?? [];
  return utterances.sort((a, b) => a.start - b.start);
}

async function summarizeEmergencyCall(transcript: TranscriptLine[]): Promise<string> {
  const lines = transcript.filter((t) => t.text && t.text.trim().length > 0);
  if (lines.length === 0) {
    return "No speech detected.";
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("[Summarizer] GEMINI_API_KEY is not set");
    return "No summary made";
  }

  const dialogue = lines.map((t) => `${t.role}: ${t.text}`).join("\n");
  const prompt = `${SUMMARY_INSTRUCTIONS}\n${dialogue}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          safetySettings: [
            { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" },
            { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 450,
          },
        }),
      }
    );

    if (!res.ok) {
      console.error("[Gemini Summary Error]:", res.status, await res.text());
      return "No summary made";
    }

    const data = await res.json();
    const summary = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return summary || "No summary made";
  } catch (err) {
    console.error("[Gemini Summary Exception]:", err);
    return "No summary made";
  }
}

// Creates the call record with the operator's notes, before responders are alerted.
// Upserts, so pressing Notify again after a failure reuses the same row.
export async function createCallRecord(
  requestId: number,
  notes: string,
  storagePath: string | null
): Promise<ActionResult> {
  if (!(await isSignedIn())) return UNAUTHORIZED;

  const admin = getAdminClient();

  const { data: req, error: reqErr } = await admin
    .from("tbl_emergency_req")
    .select("resident_id")
    .eq("id", requestId)
    .single();

  if (reqErr || !req) {
    return { success: false, error: reqErr?.message ?? "Request not found." };
  }

  const { error } = await admin
    .from("tbl_emergency_result")
    .upsert(
      {
        emergency_req_id: requestId,
        resident_id: req.resident_id,
        operator_notes: cleanNotes(notes),
        audio_path: storagePath,
        summary: "Generating summary...",
      },
      { onConflict: "emergency_req_id" }
    );

  if (error) return { success: false, error: error.message };
  return { success: true };
}

// Alerts responders and sets the request to on-standby.
// The LiveKit room stays open so the resident keeps waiting while the operator stays on the line.
export async function notifyResponder(requestId: number): Promise<ActionResult> {
  if (!(await isSignedIn())) return UNAUTHORIZED;

  const admin = getAdminClient();
  const { data: emergency, error } = await admin
    .from("tbl_emergency_req")
    .update({ status: "on-standby" })
    .eq("id", requestId)
    .select("id, category, resident_description, location_label")
    .single();

  if (error) return { success: false, error: error.message };

  try {
    await notifyResponders({
      id: emergency.id,
      category: emergency.category,
      resident_description: emergency.resident_description,
      location_label: emergency.location_label,
      // createCallRecord saves the operator's notes before Notify sends this alert.
      operator_notes: await fetchOperatorNotes(requestId),
    });
  } catch (err) {
    console.error("[notifyResponder] Push notification failed:", err);
  }

  return { success: true };
}

// Transcribes and summarizes the recording into the row created by createCallRecord.
// Runs after the response is sent and never throws, so the operator's flow continues even if this step fails.
export async function processCallRecording(requestId: number, storagePath: string): Promise<ActionResult> {
  if (!(await isSignedIn())) return UNAUTHORIZED;

  after(async () => {
    const admin = getAdminClient();

    try {
      const { data: fileData, error: downloadError } = await admin.storage
        .from("call-recordings")
        .download(storagePath);

      if (downloadError || !fileData) {
        throw new Error(`Storage download failed: ${downloadError?.message}`);
      }

      const audio = await fileData.arrayBuffer();
      const contentType = storagePath.endsWith(".m4a") ? "audio/mp4" : "audio/webm";

      const utterances = await transcribeWithDeepgram(audio, contentType);
      console.log(`[processCallRecording] Deepgram returned ${utterances.length} utterances`);

      const transcript = utterances.map((u) => ({
        role: u.channel === 0 ? "Operator" : u.channel === 1 ? "Resident" : "Unknown",
        text: u.transcript,
        start: u.start,
        end: u.end,
      }));

      const { error: transcriptErr } = await admin
        .from("tbl_emergency_result")
        .update({ call_transcript: transcript })
        .eq("emergency_req_id", requestId);

      if (transcriptErr) throw transcriptErr;

      const summary = await summarizeEmergencyCall(transcript);

      const { error: summaryErr } = await admin
        .from("tbl_emergency_result")
        .update({ summary })
        .eq("emergency_req_id", requestId);

      if (summaryErr) {
        console.error("[processCallRecording] Summary update warning:", summaryErr.message);
      }
    } catch (err) {
      console.error("[processCallRecording] failed:", errorMessage(err));

      await admin
        .from("tbl_emergency_result")
        .update({ summary: "No summary made" })
        .eq("emergency_req_id", requestId);
    }
  });

  return { success: true };
}

// Marks a prank or accidental call as cancelled, closes the LiveKit room,
// and keeps the recording & notes as proof in history.
export async function discardFalseAlarm(
  requestId: number,
  storagePath: string | null = null,
  notes = ""
): Promise<ActionResult> {
  if (!(await isSignedIn())) return UNAUTHORIZED;

  // 1. Delete the LiveKit room so the caller is disconnected immediately.
  const api = new LiveKitAPI();
  try {
    await api.room.deleteRoom(roomNameFor(requestId));
  } catch (err) {
    console.error("[discardFalseAlarm] Room already closed or failed to delete:", err);
  }

  const admin = getAdminClient();

  // 2. Set the request status to "cancelled" and get the resident_id.
  const { data: req, error: reqErr } = await admin
    .from("tbl_emergency_req")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .select("resident_id")
    .single();

  if (reqErr || !req) {
    return { success: false, error: reqErr?.message ?? "Request not found." };
  }

  // 3. Keep the recording and notes as proof in history.
  const { error: resErr } = await admin
    .from("tbl_emergency_result")
    .upsert(
      {
        emergency_req_id: requestId,
        resident_id: req.resident_id,
        operator_notes: cleanNotes(notes, "Marked as false alarm / prank call."),
        audio_path: storagePath,
        summary: "Cancelled (False alarm / prank call)",
        cancelled_at: new Date().toISOString(),
      },
      { onConflict: "emergency_req_id" }
    );

  if (resErr) return { success: false, error: resErr.message };

  return { success: true };
}