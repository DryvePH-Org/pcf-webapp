import "server-only";
import { cleanText } from "@/lib/validators/text";

// Speech to text for short voice notes (Filipino, English or Taglish). ElevenLabs Scribe is used when its key is
// set, with Groq Whisper as the fallback, so one provider being down never stops a request.
// The *_API_BASE settings exist only so tests can point at a local stand-in; production leaves them unset.
const elevenBase = () => process.env.ELEVENLABS_API_BASE || "https://api.elevenlabs.io";
const groqBase = () => process.env.GROQ_API_BASE || "https://api.groq.com";

// Both Groq keys. Voice starts with the second one and receipt photos with the first, so they share the free
// allowance (a few requests a minute, about a hundred a day per model) instead of using up the same one.
export function voiceKeys(env: Record<string, string | undefined> = process.env): string[] {
  return [...new Set([env.GROQ_API_KEY_2, env.GROQ_API_KEY].filter((key): key is string => Boolean(key)))];
}

export function transcriptionConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY || voiceKeys().length);
}

// Every service is at its limit. Nothing is broken: it works again after the wait.
export class VoiceBusyError extends Error {
  constructor(public readonly seconds: number) {
    super(`Voice is at its limit for about ${seconds} seconds.`);
  }
}

const waitSeconds = (response: Response) => {
  const value = Math.ceil(Number(response.headers.get("retry-after")));
  return value > 0 ? value : 60;
};

// While every service is at its limit nobody is asked to speak for nothing. A daily limit can last hours, so it is
// tried again after five minutes at most.
const MAX_PAUSE_SECONDS = 300;
let busyUntil = 0;
export const voiceBusySeconds = (now = Date.now()) => Math.max(0, Math.ceil((busyUntil - now) / 1000));
export const clearVoiceBusy = () => {
  busyUntil = 0;
};

async function withElevenLabs(file: Blob, name: string) {
  const form = new FormData();
  form.set("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v2");
  form.set("file", file, name);
  // The language is detected by itself (Taglish switches mid-sentence). No sound-effect tags, one speaker.
  form.set("tag_audio_events", "false");
  form.set("diarize", "false");
  const response = await fetch(`${elevenBase()}/v1/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "" },
    body: form,
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 429) throw new VoiceBusyError(waitSeconds(response));
  if (!response.ok) throw new Error(`ElevenLabs answered ${response.status}`);
  return String((await response.json()).text ?? "");
}

// Two speech models: each has its own allowance, so the second is a real backup and not the same limit again.
const GROQ_SPEECH_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];

async function withGroq(file: Blob, name: string, key: string, model: string) {
  const form = new FormData();
  form.set("file", file, name);
  form.set("model", model);
  form.set("response_format", "json");
  const response = await fetch(`${groqBase()}/openai/v1/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(20000),
  });
  if (response.status === 429) throw new VoiceBusyError(waitSeconds(response));
  if (!response.ok) throw new Error(`Groq answered ${response.status}`);
  return String((await response.json()).text ?? "");
}

// The service answered but heard no words (silence, noise): the person should speak again, nothing is broken.
export class UnclearRecordingError extends Error {}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Worth waiting for: a short limit, or a hiccup. No new try starts after STOP_MS, so an answer always comes back
// before the connection itself would be cut (100 seconds).
const WORTH_WAITING_SECONDS = 15;
const STOP_MS = 45_000;

// The text of a recording, or an error when no service could read it. Every service is tried, and once more after a
// short wait: a slower answer is better than asking someone to speak again.
export async function transcribeAudio(file: Blob, name: string): Promise<string> {
  const attempts: [string, () => Promise<string>][] = [];
  if (process.env.ELEVENLABS_API_KEY) attempts.push(["ElevenLabs", () => withElevenLabs(file, name)]);
  for (const model of GROQ_SPEECH_MODELS) for (const key of voiceKeys()) attempts.push([`Groq ${model}`, () => withGroq(file, name, key, model)]);
  if (!attempts.length) throw new Error("Voice input is not configured.");
  const waiting = voiceBusySeconds();
  if (waiting) throw new VoiceBusyError(waiting);

  const began = Date.now();
  let limits: number[] = [];
  let silent = 0;
  for (let round = 0; round < 2; round++) {
    limits = [];
    for (const [provider, run] of attempts) {
      if (Date.now() - began > STOP_MS) break;
      try {
        const text = cleanText(await run()).slice(0, 5000);
        if (text) return text;
        // two services heard nothing: there is nothing to hear
        if (++silent >= 2) break;
      } catch (error) {
        if (error instanceof VoiceBusyError) limits.push(error.seconds);
        // never log the key or the audio; the provider name and status are enough to find the problem
        console.error("transcription failed with", provider, error instanceof Error ? error.message : "unknown error");
      }
    }
    if (silent) throw new UnclearRecordingError("Could not read the recording.");
    const allLimited = limits.length === attempts.length;
    const wait = allLimited ? Math.min(...limits) : 2;
    if (round === 1 || wait > WORTH_WAITING_SECONDS || Date.now() - began > STOP_MS - wait * 1000) break;
    await sleep(wait * 1000);
  }
  if (limits.length === attempts.length) {
    const seconds = Math.min(...limits, MAX_PAUSE_SECONDS);
    busyUntil = Date.now() + seconds * 1000;
    throw new VoiceBusyError(seconds);
  }
  throw new Error("Could not read the recording.");
}
