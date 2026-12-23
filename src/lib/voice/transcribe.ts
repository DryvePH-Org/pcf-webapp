import "server-only";
import { groqBase, GroqBusyError, groqKeys, groqWaitSeconds, resetGroqLine, throughGroq } from "@/lib/groq-line";
import { cleanText } from "@/lib/validators/text";

// Speech to text for short voice notes (Filipino, English or Taglish). ElevenLabs Scribe is used when its key is
// set, with Groq Whisper as the fallback, so one provider being down never stops a request.
// The *_API_BASE settings exist only so tests can point at a local stand-in; production leaves them unset.
const elevenBase = () => process.env.ELEVENLABS_API_BASE || "https://api.elevenlabs.io";

export function transcriptionConfigured() {
  return Boolean(process.env.ELEVENLABS_API_KEY || groqKeys().length);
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

// Two speech models: each has its own allowance, so the second is a real backup and not the same limit again.
// Speech is not counted in tokens.
const SPEECH = [{ model: "whisper-large-v3-turbo", tokens: 0 }, { model: "whisper-large-v3", tokens: 0 }];
// How long a recording waits in line before the person is told to wait or use the form.
const WAIT_IN_LINE_MS = 25_000;
// A daily limit can last hours; it is looked at again after five minutes at most.
const MAX_PAUSE_SECONDS = 300;

let elevenBusyUntil = 0;
// Seconds until voice can be used, or 0 when a recording made now would be read. While every service is at its limit
// nobody is asked to speak for nothing.
export function voiceBusySeconds(now = Date.now()) {
  const eleven = process.env.ELEVENLABS_API_KEY ? Math.max(0, Math.ceil((elevenBusyUntil - now) / 1000)) : null;
  if (eleven === 0) return 0;
  const groq = groqKeys().length ? groqWaitSeconds(SPEECH, "voice") : null;
  const wait = Math.min(eleven ?? Infinity, groq ?? Infinity);
  return !Number.isFinite(wait) || wait * 1000 <= WAIT_IN_LINE_MS ? 0 : Math.min(wait, MAX_PAUSE_SECONDS);
}
export const clearVoiceBusy = () => {
  elevenBusyUntil = 0;
  resetGroqLine();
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
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 429) {
    elevenBusyUntil = Date.now() + waitSeconds(response) * 1000;
    throw new VoiceBusyError(waitSeconds(response));
  }
  if (!response.ok) throw new Error(`ElevenLabs answered ${response.status}`);
  return String((await response.json()).text ?? "");
}

async function withGroq(file: Blob, name: string) {
  const { response } = await throughGroq({
    priority: "voice",
    kinds: SPEECH,
    maxWaitMs: WAIT_IN_LINE_MS,
    send: (key, model) => {
      const form = new FormData();
      form.set("file", file, name);
      form.set("model", model);
      form.set("response_format", "json");
      return fetch(`${groqBase()}/openai/v1/audio/transcriptions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}` },
        body: form,
        signal: AbortSignal.timeout(20000),
      });
    },
  });
  return String((await response.json()).text ?? "");
}

// The service answered but heard no words (silence, noise): the person should speak again, nothing is broken.
export class UnclearRecordingError extends Error {}

// The text of a recording, or an error when no service could read it. ElevenLabs is tried first when it is set up;
// Groq then waits its turn in the shared line and tries both keys and both speech models, more than once: a slower
// answer is better than asking someone to speak again.
export async function transcribeAudio(file: Blob, name: string): Promise<string> {
  if (!transcriptionConfigured()) throw new Error("Voice input is not configured.");
  let silent = false;
  let busy: number | null = null;
  const attempts: [string, () => Promise<string>][] = [];
  if (process.env.ELEVENLABS_API_KEY && Date.now() >= elevenBusyUntil) attempts.push(["ElevenLabs", () => withElevenLabs(file, name)]);
  if (groqKeys().length) attempts.push(["Groq", () => withGroq(file, name)]);
  for (const [provider, attempt] of attempts) {
    try {
      const text = cleanText(await attempt()).slice(0, 5000);
      if (text) return text;
      silent = true;
    } catch (error) {
      if (error instanceof VoiceBusyError || error instanceof GroqBusyError) busy = Math.min(busy ?? Infinity, error.seconds);
      // never log the key or the audio; the provider name and status are enough to find the problem
      console.error("transcription failed with", provider, error instanceof Error ? error.message : "unknown error");
    }
  }
  if (silent) throw new UnclearRecordingError("Could not read the recording.");
  if (busy !== null || !attempts.length) throw new VoiceBusyError(Math.min(busy ?? MAX_PAUSE_SECONDS, MAX_PAUSE_SECONDS));
  throw new Error("Could not read the recording.");
}
