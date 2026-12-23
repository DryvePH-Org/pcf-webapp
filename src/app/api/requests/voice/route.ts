import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { withinLimit } from "@/lib/rate-limit";
import { extractBudgetRequest } from "@/lib/voice/extract-request";
import { transcribeAudio, transcriptionConfigured, UnclearRecordingError, VoiceBusyError, voiceBusySeconds } from "@/lib/voice/transcribe";
import { cleanText } from "@/lib/validators/text";

const busy = (seconds: number) =>
  Response.json(
    { error: "Voice is at its limit. Wait, or fill in the form." },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );

// Asked before someone starts speaking, so nobody records a request that cannot be read right now.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const status = !transcriptionConfigured() ? "down" : voiceBusySeconds() ? "busy" : "ready";
  return Response.json({ status }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (
    request.headers.get("origin") !==
    new URL(process.env.APP_URL ?? request.url).origin
  )
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  if (!(await withinLimit(`budget-voice:${user.id}`, 5, 60)))
    return Response.json(
      { error: "Wait a minute before trying again." },
      { status: 429 },
    );
  if (!transcriptionConfigured())
    return Response.json(
      { error: "Voice input is not configured." },
      { status: 503 },
    );
  const waiting = voiceBusySeconds();
  if (waiting) return busy(waiting);
  if (Number(request.headers.get("content-length")) > 11 * 1024 * 1024)
    return Response.json(
      { error: "Use a recording under 10 MB." },
      { status: 413 },
    );
  try {
    const body = await request.formData();
    const file = body.get("audio");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 10 * 1024 * 1024 ||
      ![
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
        "audio/wav",
        "audio/mpeg",
      ].includes(file.type.split(";")[0])
    )
      return Response.json(
        { error: "Record a short audio message, up to 60 seconds." },
        { status: 400 },
      );
    const db = await createClient();
    const funds = await db.rpc("list_request_funds");
    if (funds.error) throw new Error();
    const transcript = await transcribeAudio(file, file.name || "recording");
    const result = await extractBudgetRequest(transcript, funds.data);
    return Response.json(
      {
        transcript: cleanText(transcript),
        amount: result.amount,
        purpose: result.purpose,
        fund_id: result.fund_id,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof VoiceBusyError) return busy(error.seconds);
    // 422: the service works but heard nothing usable. 502: the service itself failed. The page words them differently.
    return Response.json(
      {
        error:
          "Could not read the recording. Try speaking clearly or fill in the form manually.",
      },
      { status: error instanceof UnclearRecordingError ? 422 : 502 },
    );
  }
}
