"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { FlowSteps, useFlowLang } from "@/components/dashboard/flow-card";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { chewyAsk, chewyHello, chewyHelps, chewySays, type ChewyState } from "@/lib/chewy";
import type { Quip, QuipMoment } from "@/lib/chewy-quips";
import { isQuiet } from "@/lib/quiet-hours";
import { cn } from "@/lib/utils";

import { CHEWY_HAPPY_EVENT } from "./celebrate";
import MOODS from "./moods.json";
import { Chewy, moodMs, type ChewyMood } from "./chewy";

// Chewy lives here: a strip of floor in the app's frame (the bottom of the sidebar, or the top bar on smaller screens).
// Left alone it potters about: strolls, looks around, yawns, licks a paw, bats a peso coin, chases a butterfly, sits
// in a box. Now and then it says something in a little bubble. When something waits for you it sits up with a "!",
// at night it naps, it hops when you finish something, a stroke (or a long press) makes it purr, and a tap gets a
// heart and what it has to say.
//
// It is kept light: only timers, no frame loop; nothing runs while the tab is in the background or while this copy
// of Chewy is hidden (the sidebar on a phone, the top bar on a computer); the animation is CSS; the lines it says are
// loaded the first time it speaks.
const CHEWY_PX = 40;
// a new key since the cat was renamed from Chewy to Chewy, so everyone meets it once more
const GREETED_KEY = "pcf:chewy-greeted";
// what Chewy does next when it is free, and how often (out of 100)
const PASTIMES: [ChewyMood, number][] = [
  ["walk", 30], ["look", 10], ["groom", 10], ["play", 10], ["yawn", 8],
  ["butterfly", 10], ["box", 8], ["think", 5], ["sneeze", 5], ["dance", 4],
];
// how long a bubble stays, and the quiet between bubbles (very random on purpose)
const BUBBLE_MS = 5500;
const firstBubbleIn = () => 20_000 + Math.random() * 40_000;
const nextBubbleIn = () => 40_000 + Math.random() * Math.random() * 200_000;
// a stroke this long (in pixels, without stopping) counts as petting; a press this long on a touch screen too
const STROKE_PX = 60;
const HOLD_MS = 450;
const PURR_AFTER_MS = 900;

function pickPastime(): ChewyMood {
  let roll = Math.random() * 100;
  for (const [mood, weight] of PASTIMES) {
    roll -= weight;
    if (roll < 0) return mood;
  }
  return "walk";
}

function stateFrom(badges: NavIndicators, now: Date): ChewyState {
  const busiest = Object.entries(badges).sort((a, b) => b[1].action - a[1].action)[0];
  return {
    waiting: Object.values(badges).reduce((sum, item) => sum + item.action, 0),
    waitingHref: busiest && busiest[1].action > 0 ? busiest[0] : null,
    receiptsDue: false,
    night: isQuiet(now),
  };
}

// Every strip downloaded once, while the browser is idle, so a new mood never shows an empty frame on first use.
let preloaded = false;
function preloadStrips() {
  if (preloaded) return;
  preloaded = true;
  for (const mood of Object.keys(MOODS)) new Image().src = `/chewy/chewy-${mood}.png`;
}

// what Chewy says, and where: the middle of Chewy and the room the bubble has, all measured from the left of the floor
type Bubble = { text: string; center: number; min: number; max: number };

export function ChewyPet({ role, badges, bubble = "above", className }: { role: Role; badges: NavIndicators; bubble?: "above" | "below"; className?: string }) {
  const lang = useFlowLang();
  const floor = useRef<HTMLDivElement>(null);
  const walker = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [walkMs, setWalkMs] = useState(0);
  const [facingLeft, setFacingLeft] = useState(false);
  // what Chewy is busy with right now (a stroll, a yawn, a hop); null when it just sits
  const [activity, setActivity] = useState<ChewyMood | null>(null);
  const [purring, setPurring] = useState(false);
  const [saying, setSaying] = useState<Bubble | null>(null);
  const [open, setOpen] = useState(false);
  const [flow, setFlow] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // false while the tab is in the background: Chewy rests then, and so does the page
  const [awake, setAwake] = useState(true);

  const state = stateFrom(badges, now);
  const says = chewySays(state, lang);
  // something to say, or asleep: Chewy stays put; otherwise it potters about now and then
  const settled = says.mood !== "idle";
  const mood: ChewyMood = purring ? "purr" : (activity ?? says.mood);
  // only the copy of Chewy on screen does anything (the other one is display: none)
  const shown = () => Boolean(floor.current?.offsetParent);

  // the clock decides when it is night
  useEffect(() => {
    if (!awake) return;
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [awake]);

  useEffect(() => {
    const look = () => setAwake(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);

  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 3000));
    idle(preloadStrips);
  }, []);

  // a short moment (a hop, a heart), then back to whatever Chewy was doing
  const moment = useRef(0);
  function play(next: ChewyMood, ms: number) {
    window.clearTimeout(moment.current);
    setActivity(next);
    moment.current = window.setTimeout(() => setActivity(null), ms);
  }

  // ---------------------------------------------------------------- the bubble
  const recent = useRef<string[]>([]);
  const quips = useRef<typeof import("@/lib/chewy-quips") | null>(null);
  const hush = useRef(0);
  async function speak(extra: Partial<QuipMoment> = {}) {
    const container = floor.current;
    const cat = walker.current;
    if (!container || !cat || !shown()) return;
    quips.current ??= await import("@/lib/chewy-quips");
    const { pickQuip, quipText } = quips.current;
    const quip: Quip = pickQuip({ now: new Date(), role, waiting: state.waiting, night: state.night, ...extra }, recent.current);
    recent.current = [quip.en, ...recent.current].slice(0, 12);
    // over Chewy in the sidebar and kept inside it; under Chewy on a phone and kept inside the screen
    const box = container.getBoundingClientRect();
    const chewy = cat.getBoundingClientRect();
    const gutter = 12;
    const [min, max] = bubble === "above" ? [box.left, box.right] : [gutter, window.innerWidth - gutter];
    setSaying({ text: quipText(quip, lang), center: chewy.left + chewy.width / 2 - box.left, min: min - box.left, max: max - box.left });
    if (quip.mood && !extra.petted && !purring) play(quip.mood, Math.max(moodMs(quip.mood), 1500));
    window.clearTimeout(hush.current);
    hush.current = window.setTimeout(() => setSaying(null), BUBBLE_MS);
  }

  // timers and listeners call the latest speak, so a line reads the language and the counts of now
  const speakNow = useRef(speak);
  useEffect(() => {
    speakNow.current = speak;
  });

  // the bubble is placed once its width is known: centred on Chewy, inside its room, the arrow pointing at Chewy
  const bubbleEl = useRef<HTMLDivElement>(null);
  const arrowEl = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = bubbleEl.current;
    if (!saying || !el || !arrowEl.current) return;
    const width = el.offsetWidth;
    const left = Math.min(Math.max(saying.center - width / 2, saying.min), saying.max - width);
    el.style.left = `${left}px`;
    arrowEl.current.style.left = `${Math.min(Math.max(saying.center - left, 12), width - 12) - 4}px`;
  }, [saying]);

  // now and then, very randomly, Chewy says something (rarer at night, never while the menu is open)
  useEffect(() => {
    if (!awake || open) return;
    let timer = window.setTimeout(function chatter() {
      // not over a dialog someone is using
      if (shown() && !document.querySelector("[role=dialog], [role=alertdialog]")) void speakNow.current();
      timer = window.setTimeout(chatter, nextBubbleIn() * (isQuiet(new Date()) ? 3 : 1));
    }, firstBubbleIn());
    return () => window.clearTimeout(timer);
  }, [awake, open]);

  // the menu and the bubble never show together
  useEffect(() => {
    if (open) setSaying(null);
  }, [open]);

  // a hop (and sometimes a cheer) for every celebration in the app
  useEffect(() => {
    const hop = () => {
      play("happy", 1800);
      if (Math.random() < 0.5) void speakNow.current({ cheered: true });
    };
    window.addEventListener(CHEWY_HAPPY_EVENT, hop);
    return () => window.removeEventListener(CHEWY_HAPPY_EVENT, hop);
  }, []);

  // ---------------------------------------------------------------- petting
  // a stroke with the mouse, or a press (or a stroke) with a finger; the purr lasts a moment after the last touch
  const stroke = useRef({ distance: 0, x: 0, y: 0, at: 0, held: false, pets: 0 });
  const purrEnds = useRef(0);
  const holdTimer = useRef(0);
  const skipClick = useRef(false);
  function purr() {
    window.clearTimeout(purrEnds.current);
    purrEnds.current = window.setTimeout(() => setPurring(false), PURR_AFTER_MS);
    if (purring) return;
    // stop where it is if it was walking
    if (walker.current && activity === "walk") {
      setX(new DOMMatrixReadOnly(getComputedStyle(walker.current).transform).m41);
      setWalkMs(0);
      setActivity(null);
    }
    setPurring(true);
    stroke.current.pets += 1;
    // the first pet, then every third one, gets a word
    if (stroke.current.pets % 3 === 1 && !open) void speak({ petted: true });
  }
  function onPointerMove(event: ReactPointerEvent) {
    const s = stroke.current;
    if (event.pointerType === "touch" && !s.held && event.buttons === 0) return;
    const at = event.timeStamp;
    if (at - s.at > 400) s.distance = 0;
    else s.distance += Math.hypot(event.clientX - s.x, event.clientY - s.y);
    s.x = event.clientX;
    s.y = event.clientY;
    s.at = at;
    if (s.distance > STROKE_PX || s.held) purr();
  }
  function onPointerDown(event: ReactPointerEvent) {
    if (event.pointerType === "mouse") return;
    stroke.current = { ...stroke.current, distance: 0, x: event.clientX, y: event.clientY, at: event.timeStamp, held: false };
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      stroke.current.held = true;
      skipClick.current = true;
      purr();
    }, HOLD_MS);
  }
  function onPointerUp() {
    window.clearTimeout(holdTimer.current);
    if (stroke.current.held) {
      stroke.current.held = false;
      purr();
    }
  }

  // the floor can shrink (a phone turned, a window narrowed): Chewy stays on it
  useEffect(() => {
    const keep = () => setX((at) => Math.min(at, Math.max(0, (floor.current?.clientWidth ?? 0) - CHEWY_PX)));
    const watcher = new ResizeObserver(keep);
    if (floor.current) watcher.observe(floor.current);
    return () => watcher.disconnect();
  }, []);

  // left alone: sit a while, then do something, then sit again
  useEffect(() => {
    if (!awake || settled || open || purring || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const sit = () => {
      timer = window.setTimeout(next, 4000 + Math.random() * 6000);
    };
    const next = () => {
      if (!shown()) return sit();
      const pastime = pickPastime();
      const room = Math.max(0, (floor.current?.clientWidth ?? 0) - CHEWY_PX);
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
      const busy: ChewyMood = pastime === "walk" ? "look" : pastime;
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
  }, [awake, settled, open, purring]);

  // the first time someone opens the app on this device, Chewy says hello and introduces itself
  useEffect(() => {
    let met = true;
    try {
      met = window.localStorage.getItem(GREETED_KEY) === "1";
    } catch {
      // without storage Chewy does not insist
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

  useEffect(
    () => () => {
      for (const timer of [moment.current, hush.current, purrEnds.current, holdTimer.current]) window.clearTimeout(timer);
    },
    [],
  );

  const chip = "inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-medium hover:bg-muted";
  const bubbleText = (
    <>
      <p className="font-semibold">{chewyHello(lang)}</p>
      <p className="mt-1 text-muted-foreground">{says.text}</p>
      {says.link ? (
        <Link href={says.link.href} onClick={() => setOpen(false)} className="tap-link mt-1 inline-block font-semibold underline underline-offset-4">
          {says.link.label}
        </Link>
      ) : null}
      <p className="mt-3 font-medium">{chewyAsk(lang)}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chewyHelps(role, lang).map((help) => (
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
      <div
        ref={walker}
        className="absolute bottom-0 left-0"
        style={{ transform: `translateX(${x}px)`, transition: `transform ${mood === "walk" ? walkMs : 0}ms linear` }}
      >
        <button
          type="button"
          onClick={() => {
            // a long press was a pet, not a tap
            if (skipClick.current) {
              skipClick.current = false;
              return;
            }
            if (!open) play("love", moodMs("love"));
            setOpen((value) => !value);
          }}
          onPointerMove={onPointerMove}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerUp}
          onContextMenu={(event) => event.preventDefault()}
          aria-expanded={open}
          aria-label={lang === "en" ? "Chewy, your petty cat assistant" : "Si Chewy, ang petty cat assistant mo"}
          title={lang === "en" ? "Chewy. Tap to talk, stroke to pet" : "Si Chewy. I-tap para kausapin, haplusin para alagaan"}
          // a finger on Chewy pets it; it does not scroll or select the page
          className="block touch-none select-none rounded-md outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Chewy mood={mood} flip={facingLeft && mood === "walk"} decorative />
        </button>
      </div>

      {saying ? (
        // chatter only, so screen readers are not interrupted: what needs doing is in the menu
        <div
          ref={bubbleEl}
          aria-hidden
          className={cn(
            "pointer-events-none absolute z-40 rounded-xl border bg-popover px-2.5 py-1.5 text-xs leading-snug text-popover-foreground shadow-md motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95",
            bubble === "above" ? "bottom-full mb-2" : "top-full mt-2",
          )}
          style={{ width: "max-content", maxWidth: Math.min(208, saying.max - saying.min) }}
        >
          {saying.text}
          <span
            ref={arrowEl}
            className={cn(
              "absolute size-2 rotate-45 border bg-popover",
              bubble === "above" ? "-bottom-1 border-t-0 border-l-0" : "-top-1 border-r-0 border-b-0",
            )}
          />
        </div>
      ) : null}

      {open ? (
        <div
          role="dialog"
          aria-label="Chewy"
          className={cn(
            "z-50 rounded-2xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg",
            // in the sidebar the bubble spans the floor above Chewy; in the top bar it drops below, across the screen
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
