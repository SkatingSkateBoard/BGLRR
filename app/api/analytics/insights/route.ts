import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Same model as app/actions/livekit.ts.
const MODEL = "gemini-3.5-flash-lite";
const MAX_PAYLOAD_CHARS = 20000;

const PROMPT = `You help barangay operators understand emergency report figures.
Using only the figures below, write a short plain-English summary for the selected period.
Use these headings, each followed by one to three short bullets:
Overview, Busiest times, Hotspots, Response times, Suggested focus.
Do not invent numbers. If a figure is zero or missing, say so. Keep it under 200 words.

Figures (JSON):
`;

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const role = user?.app_metadata?.role;

  if (!user || (role !== "operator" && role !== "admin")) {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI summary is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => null);
  if (!body?.analytics || !body?.range) {
    return NextResponse.json({ error: "Missing analytics data." }, { status: 400 });
  }

  // Aggregated figures only. Never send resident names or incident descriptions.
  const figures = JSON.stringify({ range: body.range, analytics: body.analytics }).slice(0, MAX_PAYLOAD_CHARS);

  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: PROMPT + figures }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 700 },
        }),
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch {
    return NextResponse.json({ error: "The AI service did not respond. Try again." }, { status: 502 });
  }

  if (!res.ok) {
    return NextResponse.json({ error: "The AI service returned an error." }, { status: 502 });
  }

  const json = await res.json();
  const text: string | undefined = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
  if (!text) {
    return NextResponse.json({ error: "The AI service returned no summary." }, { status: 502 });
  }

  return NextResponse.json({ insights: text });
}