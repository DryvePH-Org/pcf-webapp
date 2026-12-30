"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { barPlace, stepAside } from "@/components/shared/action-bar";

export type HeardRequest = { transcript: string; amount: string; purpose: string; fund_id: string };
type Problem = "down" | "mic" | "unsupported" | "unclear" | "busy";
type State = "idle" | "asking" | "recording" | "writing";

const MAX_SECONDS = 60;
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

async function readRecording(audio: Blob): Promise<HeardRequest | Problem> {
  if (!audio.size || audio.size > MAX_BYTES) return "unclear";
  const data = new FormData();
  const extension = audio.type.includes("mp4") ? "mp4" : audio.type.includes("ogg") ? "ogg" : "webm";
  data.set("audio", audio, `request.${extension}`);
  try {
    const response = await fetch("/api/requests/voice", { method: "POST", body: data, signal: AbortSignal.timeout(115_000) });
    if (response.status === 429) return "busy";
    if ([400, 413, 422].includes(response.status)) return "unclear";
    if (!response.ok) return "down";
    return (await response.json()) as HeardRequest;
  } catch {
    return "down";
  }
}

// What to say, and one big microphone button. When voice cannot be used the form is always offered.
export function VoiceRecorder({ fundNames, onHeard, onUseForm }: { fundNames: string[]; onHeard: (heard: HeardRequest) => void; onUseForm: () => void }) {
  const messages = useMessages().requests;
  const m = messages.voice;
  const [state, setState] = useState<State>("idle");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const active = useRef(true);
  const starting = useRef(false);
  // a recording that could not be sent through is kept, so trying again does not mean speaking again
  const [kept, setKept] = useState<Blob | null>(null);

  useEffect(() => {
    active.current = true;
    // Say so before they speak, not after. If this check itself fails, recording is simply allowed.
    void fetch("/api/requests/voice", { signal: AbortSignal.timeout(8_000) })
      .then((response) => (response.ok ? response.json() : null))
      .then((answer) => {
        if (active.current && !recorder.current && !starting.current && (answer?.status === "busy" || answer?.status === "down")) setProblem(answer.status);
      })
      .catch(() => undefined);
    return () => {
      active.current = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const fail = (what: Problem) => {
    setState("idle");
    setProblem(what);
  };

  async function read(audio: Blob) {
    setProblem(null);
    setState("writing");
    const result = await readRecording(audio);
    if (!active.current) return;
    if (typeof result !== "string") return onHeard(result);
    setKept(result === "down" || result === "busy" ? audio : null);
    fail(result);
  }

  async function start() {
    if (starting.current) return;
    setProblem(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return fail("unsupported");
    starting.current = true;
    setState("asking");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) return stream.getTracks().forEach((track) => track.stop());
      const capture = stream;
      const mimeType = TYPES.find((type) => MediaRecorder.isTypeSupported(type));
      const instance = new MediaRecorder(capture, mimeType ? { mimeType } : undefined);
      recorder.current = instance;
      const chunks: Blob[] = [];
      instance.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      instance.onstop = async () => {
        if (timer.current) clearInterval(timer.current);
        capture.getTracks().forEach((track) => track.stop());
        if (!active.current) return;
        await read(new Blob(chunks, { type: instance.mimeType }));
      };
      instance.start();
      setSeconds(0);
      setState("recording");
      const began = Date.now();
      timer.current = setInterval(() => {
        const passed = Math.floor((Date.now() - began) / 1000);
        setSeconds(Math.min(passed, MAX_SECONDS));
        if (passed >= MAX_SECONDS && instance.state === "recording") instance.stop();
      }, 250);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (active.current) fail("mic");
    } finally {
      starting.current = false;
    }
  }

  function press() {
    if (state === "recording") {
      if (recorder.current?.state === "recording") recorder.current.stop();
    } else if (state === "idle") void start();
  }

  if (problem) {
    const [title, body] = {
      down: [m.downTitle, m.downBody],
      mic: [m.micTitle, m.micBody],
      unsupported: [m.unsupportedTitle, m.unsupportedBody],
      unclear: [m.unclearTitle, m.unclearBody],
      busy: [m.busyTitle, m.busyBody],
    }[problem];
    // Speaking again is the likely way out only when the recording itself was the problem.
    const again = <Button key="again" className="h-13 text-base font-bold" variant={problem === "unclear" ? "default" : "outline"} onClick={() => void (kept ? read(kept) : start())}>{m.retry}</Button>;
    const form = <Button key="form" className="h-13 text-base font-bold" variant={problem === "unclear" ? "outline" : "default"} onClick={onUseForm}>{messages.choose.formName}</Button>;
    return (
      <div className="space-y-4">
        <Callout tone="warning" title={title}>{body}{kept ? ` ${m.kept}` : ""}</Callout>
        <div className="grid gap-2">{problem === "unclear" ? [again, form] : [form, again]}</div>
      </div>
    );
  }

  const recording = state === "recording";
  const label = recording ? m.stop : state === "writing" ? m.writing : state === "asking" ? m.allow : m.tap;
  const guide = [
    [m.amount, m.amountHint],
    [m.purpose, m.purposeHint],
    [m.fund, fundNames.join(", ")],
  ];
  return (
    <div className="flex flex-col items-center gap-3 rounded-[1.25rem] bg-card p-4 text-center shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:p-6 dark:ring-foreground/10">
      <h2 className="text-lg font-bold tracking-tight">{m.guideTitle}</h2>
      <ol className="grid w-full gap-2 text-left">
        {guide.map(([name, hint], index) => (
          <li key={name} className="flex items-center gap-3 rounded-2xl bg-background p-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-strong text-sm font-bold text-white">{index + 1}</span>
            <span className="min-w-0">
              <span className="block text-[15px] leading-snug font-semibold">{name}</span>
              <span className="block text-[13px] leading-snug break-words text-muted-foreground">{hint}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground">{m.example(fundNames[0] ?? "")}</p>
      <p className="text-xs text-muted-foreground">{m.privacy}</p>
      <div ref={stepAside} className={cn(barPlace, "flex w-full flex-col items-center gap-1.5 rounded-2xl bg-card pt-2 pb-1.5 sm:gap-2 sm:pt-3")}>
        <button
          type="button"
          onClick={press}
          disabled={state === "asking" || state === "writing"}
          aria-label={label}
          className={cn(
            "flex size-18 items-center sm:size-24 justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 [&_svg]:size-8 sm:[&_svg]:size-10",
            recording && "bg-red-600 text-white ring-8 ring-red-600/25 hover:bg-red-700 motion-safe:animate-pulse",
          )}
        >
          {recording ? <Square className="fill-current" /> : <Mic />}
        </button>
        <p role="status" className="text-[17px] font-bold">{label}</p>
        {recording ? <p className="text-sm text-muted-foreground tabular-nums">{clock(seconds)} / {clock(MAX_SECONDS)}</p> : null}
      </div>
    </div>
  );
}
