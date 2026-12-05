"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { FlowSteps, useFlowLang } from "@/components/dashboard/flow-card";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { pisoAsk, pisoHello, pisoHelps, pisoSays, type PisoState } from "@/lib/piso";
import { isQuiet } from "@/lib/quiet-hours";
import { cn } from "@/lib/utils";

import { PISO_HAPPY_EVENT } from "./celebrate";
import { Piso, moodMs, type PisoMood } from "./piso";

// Piso lives here: a strip of floor in the app's frame (the bottom of the sidebar, or the top bar on smaller screens).
// Left alone it potters about: strolls, looks around, yawns, licks a paw, bats a peso coin. When something waits for
// you it sits up with a "!", at night it naps, it hops when you finish something, and a tap gets a heart and what it
// has to say.
const PISO_PX = 40;
const GREETED_KEY = "pcf:piso-greeted";
// what Piso does next when it is free, and how often (out of 100)
const PASTIMES: [PisoMood, number][] = [["walk", 40], ["look", 15], ["groom", 15], ["play", 15], ["yawn", 15]];

function pickPastime(): PisoMood {
  let roll = Math.random() * 100;
  for (const [mood, weight] of PASTIMES) {
    roll -= weight;
    if (roll < 0) return mood;
  }
  return "walk";
}

function stateFrom(badges: NavIndicators, now: Date): PisoState {
  const busiest = Object.entries(badges).sort((a, b) => b[1].action - a[1].action)[0];
  return {
    waiting: Object.values(badges).reduce((sum, item) => sum + item.action, 0),
    waitingHref: busiest && busiest[1].action > 0 ? busiest[0] : null,
    receiptsDue: false,
    night: isQuiet(now),
  };
}

export function PisoPet({ role, badges, bubble = "above", className }: { role: Role; badges: NavIndicators; bubble?: "above" | "below"; className?: string }) {
  const lang = useFlowLang();
  const floor = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [walkMs, setWalkMs] = useState(0);
  const [facingLeft, setFacingLeft] = useState(false);
  // what Piso is busy with right now (a stroll, a yawn, a hop); null when it just sits
  const [activity, setActivity] = useState<PisoMood | null>(null);
  const [open, setOpen] = useState(false);
  const [flow, setFlow] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const says = pisoSays(stateFrom(badges, now), lang);
  // something to say, or asleep: Piso stays put; otherwise it potters about now and then
  const settled = says.mood !== "idle";
  const mood: PisoMood = activity ?? says.mood;

  // the clock decides when it is night
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // a short moment (a hop, a heart), then back to whatever Piso was doing
  const moment = useRef(0);
  function play(next: PisoMood, ms: number) {
    window.clearTimeout(moment.current);
    setActivity(next);
    moment.current = window.setTimeout(() => setActivity(null), ms);
  }

  // a hop for every celebration in the app
  useEffect(() => {
    const hop = () => play("happy", 1800);
    window.addEventListener(PISO_HAPPY_EVENT, hop);
    return () => window.removeEventListener(PISO_HAPPY_EVENT, hop);
  }, []);

  // the floor can shrink (a phone turned, a window narrowed): Piso stays on it
  useEffect(() => {
    const keep = () => setX((at) => Math.min(at, Math.max(0, (floor.current?.clientWidth ?? 0) - PISO_PX)));
    const watcher = new ResizeObserver(keep);
    if (floor.current) watcher.observe(floor.current);
    return () => watcher.disconnect();
  }, []);

  // left alone: sit a while, then do something, then sit again
  useEffect(() => {
    if (settled || open || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const sit = () => {
      timer = window.setTimeout(next, 4000 + Math.random() * 6000);
    };
    const next = () => {
      const pastime = pickPastime();
      const room = Math.max(0, (floor.current?.clientWidth ?? 0) - PISO_PX);
      if (pastime === "walk" && room >= 12) {
        setX((from) => {
          const to = Math.round(Math.random() * room);
          const ms = Math.max(600, Math.abs(to - from) * 28);
          setFacingLeft(to < from);
          setWalkMs(ms);
          setActivity("walk");
          timer = window.setTimeout(() => {
            setActivity(null);
            sit();
          }, ms);
          return to;
        });
        return;
      }
      const busy: PisoMood = pastime === "walk" ? "look" : pastime;
      setActivity(busy);
      timer = window.setTimeout(() => {
        setActivity(null);
        sit();
      }, moodMs(busy) * (busy === "groom" ? 2 : 1));
    };
    sit();
    return () => {
      window.clearTimeout(timer);
      // stop pottering, but let a heart or a hop that just started finish
      setActivity((current) => (current && PASTIMES.some(([pastime]) => pastime === current) ? null : current));
    };
  }, [settled, open]);

  // the first time someone opens the app on this device, Piso says hello and introduces itself
  useEffect(() => {
    let met = true;
    try {
      met = window.localStorage.getItem(GREETED_KEY) === "1";
    } catch {
      // without storage Piso does not insist
    }
    if (met || !floor.current?.offsetParent) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(GREETED_KEY, "1");
      } catch {
        // greeted for this visit only
      }
      play("love", moodMs("love"));
      setOpen(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // a tap outside closes the bubble
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!floor.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const chip = "inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium hover:bg-muted";
  const bubbleText = (
    <>
      <p className="font-semibold">{pisoHello(lang)}</p>
      <p className="mt-1 text-muted-foreground">{says.text}</p>
      {says.link ? (
        <Link href={says.link.href} onClick={() => setOpen(false)} className="tap-link mt-1 inline-block font-semibold underline underline-offset-4">
          {says.link.label}
        </Link>
      ) : null}
      <p className="mt-3 font-medium">{pisoAsk(lang)}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {pisoHelps(role, lang).map((help) => (
          <Link key={help.href} href={help.href} onClick={() => setOpen(false)} className={chip}>
            {help.label}
          </Link>
        ))}
        <button
          type="button"
          className={chip}
          onClick={() => {
            setOpen(false);
            setFlow(true);
          }}
        >
          {lang === "en" ? "How it works" : "Paano ito gumagana"}
        </button>
      </div>
    </>
  );

  return (
    <div ref={floor} className={cn("relative h-10 min-w-10 print:hidden", className)}>
      <button
        type="button"
        onClick={() => {
          if (!open) play("love", moodMs("love"));
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={lang === "en" ? "Piso, your petty cat assistant" : "Si Piso, ang petty cat assistant mo"}
        title="Piso"
        className="absolute bottom-0 left-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ transform: `translateX(${x}px)`, transition: `transform ${mood === "walk" ? walkMs : 0}ms linear` }}
      >
        <Piso mood={mood} flip={facingLeft && mood === "walk"} decorative />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Piso"
          className={cn(
            "z-50 rounded-2xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg",
            // in the sidebar the bubble spans the floor above Piso; in the top bar it drops below, across the screen
            bubble === "above" ? "absolute -inset-x-1 bottom-full mb-2" : "fixed inset-x-4 top-[calc(3.5rem+env(safe-area-inset-top)+0.5rem)] mx-auto max-w-sm",
          )}
        >
          {bubbleText}
        </div>
      ) : null}

      <ResponsiveDialog open={flow} onOpenChange={setFlow} title={lang === "en" ? "How it works" : "Paano ito gumagana"}>
        <FlowSteps role={role} />
      </ResponsiveDialog>
    </div>
  );
}
