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

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

// Returns the server client if a user is signed in, otherwise null
async function getAuthedClient() {
  const supabase = await createServerSideClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user ? supabase : null;
}

async function transcribeWithDeepgram(
  audio: ArrayBuffer,
  contentType: string
): Promise<Utterance[]> {
  const apiKey = process.env.DEEPGRAM_API_KEY;
  if (!apiKey) throw new Error("DEEPGRAM_API_KEY is not set");

  const params = new URLSearchParams([
    ["model", "nova-3"],
    ["language", "multi"],
    ["language_hint", "tl"],
    ["language_hint", "en"],
    ["multichannel", "true"],
    ["smart_format", "true"],
    ["utterances", "true"],
    ["utt_split", "1.2"],

    // Tagalog / Taglish emergency terms
    ["keyterm", "rinig"],
    ["keyterm", "saklolo"],
    ["keyterm", "sunog"],
    ["keyterm", "ambulansya"],
    ["keyterm", "barangay"],
    ["keyterm", "aksidente"],
    ["keyterm", "baha"],

    // Quezon City / Metro Manila landmarks & districts
    ["keyterm", "Quezon City"],
    ["keyterm", "Commonwealth"],
    ["keyterm", "Novaliches"],
    ["keyterm", "Cubao"],
    ["keyterm", "Fairview"],
    ["keyterm", "EDSA"],
    ["keyterm", "Katipunan"],
    ["keyterm", "Batasan"],
  ]);

  const audioBytes = new Uint8Array(audio);

  const res = await fetch(`https://api.deepgram.com/v1/listen?${params.toString()}`, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": contentType,
    },
    body: audioBytes,
  });

  if (!res.ok) {
    throw new Error(`Deepgram ${res.status}: ${await res.text()}`);
  }

  const json: any = await res.json();
  const utterances: Utterance[] = json.results?.utterances ?? [];
  return utterances.sort((a, b) => a.start - b.start);
}

async function summarizeEmergencyCall(
  transcript: { role: string; text: string }[]
): Promise<string> {
  const cleanTranscript = (transcript ?? []).filter(
    (t) => t.text && t.text.trim().length > 0
  );

  if (cleanTranscript.length === 0) {
    return "No speech detected.";
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("[Summarizer] GEMINI_API_KEY is not set");
    return "No summary made";
  }

  const dialogue = transcript.map((t) => `${t.role}: ${t.text}`).join("\n");

  const prompt = `Summarize this Taglish emergency call transcript into a clean, minimalist incident report for rapid response dispatchers.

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

    Transcript:
    ${dialogue}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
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
): Promise<{ success: true } | { success: false; error: string }> {
  // TODO (required before going live): verify the caller is the operator for this request.
  if (!(await getAuthedClient())) return { success: false, error: "Unauthorized" };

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
        operator_notes: notes.trim().slice(0, 5000),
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
export async function notifyResponder(requestId: number) {
  if (!(await getAuthedClient())) return { success: false, error: "Unauthorized" };

  const admin = getAdminClient();
  const { data: emergency, error } = await admin
    .from("tbl_emergency_req")
    .update({ status: "on-standby" })
    .eq("id", requestId)
    .select("id, category, resident_description")
    .single();

  if (error) return { success: false, error: error.message };

  try {
    await notifyResponders({
      id: emergency.id,
      category: emergency.category,
      resident_description: emergency.resident_description,
    });
  } catch (e) {
    console.error("[notifyResponder] Push notification failed:", e);
  }

  return { success: true };
}

// Transcribes and summarizes the recording into the row created by createCallRecord.
// Never throws, so the operator's flow continues even if this step fails.
export async function processCallRecording(requestId: number, storagePath: string) {
  if (!(await getAuthedClient())) return { success: false, error: "Unauthorized" };

  after(async () => {
    const supabaseAdmin = getAdminClient();

    try {
      const { data: fileData, error: downloadError } = await supabaseAdmin.storage
        .from("call-recordings")
        .download(storagePath);

      if (downloadError || !fileData) {
        throw new Error(`Storage download failed: ${downloadError?.message}`);
      }

      const audio = await fileData.arrayBuffer();
      const contentType = storagePath.endsWith(".m4a") ? "audio/mp4" : "audio/webm";

      const utterances = await transcribeWithDeepgram(audio, contentType);
      console.log(`[processCallRecording] Deepgram returned ${utterances.length} utterances`);

      const formattedTranscript = utterances.map((u) => ({
        role: u.channel === 0 ? "Operator" : u.channel === 1 ? "Resident" : "Unknown",
        text: u.transcript,
        start: u.start,
        end: u.end,
      }));

      const { error: transcriptErr } = await supabaseAdmin
        .from("tbl_emergency_result")
        .update({ call_transcript: formattedTranscript })
        .eq("emergency_req_id", requestId);

      if (transcriptErr) throw transcriptErr;

      const summaryText = await summarizeEmergencyCall(formattedTranscript);

      const { error: summaryErr } = await supabaseAdmin
        .from("tbl_emergency_result")
        .update({ summary: summaryText })
        .eq("emergency_req_id", requestId);

      if (summaryErr) {
        console.error("[processCallRecording] Summary update warning:", summaryErr.message);
      }
    } catch (bgErr: any) {
      console.error("[processCallRecording] failed:", bgErr?.message);

      await supabaseAdmin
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
  notes: string = ""
): Promise<{ success: true } | { success: false; error: string }> {
  if (!(await getAuthedClient())) return { success: false, error: "Unauthorized" };

  // 1. Delete the LiveKit room so the caller is disconnected immediately
  const api = new LiveKitAPI();
  try {
    await api.room.deleteRoom(`emergency-${requestId}`);
  } catch (e) {
    console.error("[discardFalseAlarm] Room already closed or failed to delete:", e);
  }

  const admin = getAdminClient();

  // 2. Fetch resident_id and update the request status to "cancelled"
  const { data: req, error: reqErr } = await admin
    .from("tbl_emergency_req")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .select("resident_id")
    .single();

  if (reqErr || !req) {
    return { success: false, error: reqErr?.message ?? "Request not found." };
  }

  // 3. Keep the audio recording & notes in tbl_emergency_result for proof
  const { error: resErr } = await admin.from("tbl_emergency_result").upsert(
    {
      emergency_req_id: requestId,
      resident_id: req.resident_id,
      operator_notes: notes.trim().slice(0, 5000) || "Marked as false alarm / prank call.",
      audio_path: storagePath,
      summary: "Cancelled (False alarm / prank call)",
    },
    { onConflict: "emergency_req_id" }
  );

  if (resErr) return { success: false, error: resErr.message };

  return { success: true };
}