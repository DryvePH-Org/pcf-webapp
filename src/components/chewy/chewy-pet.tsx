"use client";

import dynamic from "next/dynamic";
import Link from "@/components/shared/link";
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { FlowSteps, useFlowLang } from "@/components/dashboard/flow-card";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { chewyAsk, chewyHello, chewyHelps, chewySays, type ChewyState } from "@/lib/chewy";
import type { Quip, QuipMoment } from "@/lib/chewy-quips";
import { isQuiet } from "@/lib/quiet-hours";
import type { PetSettings } from "@/lib/pet";
import { petStrip, stripUrl } from "@/lib/pet-colors";
import { cn } from "@/lib/utils";

import { CHEWY_HAPPY_EVENT } from "./celebrate";
import MOODS from "./moods.json";
import { Chewy, moodMs, type ChewyMood } from "./chewy";
import { usePet } from "./pet-context";
import type { Hold } from "./pet-flight";

const loadFlight = () => import("./pet-flight");
const PetFlight = dynamic(loadFlight, { ssr: false });

// Chewy lives here: a strip of floor in the app's frame (the bottom of the sidebar, or the top bar on smaller screens).
// Left alone it potters about: strolls, looks around, yawns, licks a paw, bats a peso coin, chases a butterfly, sits
// in a box. Now and then it says something in a little bubble. When something waits for you it sits up with a "!",
// at night it naps, it hops when you finish something, a stroke (or a long press) makes it purr, and a tap gets a
// heart and what it has to say. Pull it off its floor and it can be carried over the whole app; let go, it rides home
// (pet-flight.tsx).
//
// It is kept light: only timers, no frame loop on the floor; nothing runs while the tab is in the background or while this copy
// of Chewy is hidden (the sidebar on a phone, the top bar on a computer); the animation is CSS; the lines it says are
// loaded the first time it speaks.
// 40 pixels, or 80 for a big pet in the side menu
const CHEWY_PX = 40;
// a new key since the cat was renamed from Chewy to Chewy, so everyone meets it once more
const GREETED_KEY = "pcf:chewy-greeted";
// what Chewy does next when it is free, and how often (weights; the owner can switch moves off)
const PASTIMES: [ChewyMood, number][] = [
  ["walk", 30], ["look", 10], ["groom", 10], ["play", 10], ["yawn", 8],
  ["butterfly", 10], ["box", 8], ["think", 5], ["sneeze", 5], ["dance", 4],
  ["stretch", 6], ["rollover", 4], ["chase", 4], ["jump", 4], ["snack", 4], ["count", 5], ["peek", 3],
];
// how long it sits between moves, by its owner's choice of energy
const SIT_FOR = { calm: 2.2, normal: 1, playful: 0.45 } as const;
// how long between bubbles, by its owner's choice of chattiness
const TALK_EVERY = { often: 0.4, sometimes: 1, never: Infinity } as const;
// how long a bubble stays, and the quiet between bubbles (very random on purpose)
const BUBBLE_MS = 5500;
const firstBubbleIn = () => 20_000 + Math.random() * 40_000;
const nextBubbleIn = () => 40_000 + Math.random() * Math.random() * 200_000;
// a stroke this long (in pixels, without stopping) counts as petting; a press this long on a touch screen too
const STROKE_PX = 60;
const HOLD_MS = 450;
const PURR_AFTER_MS = 900;
// a mouse that moves this far with the button down picks the pet up; a finger strokes it first, so it has to pull this far
// off the pet
const PULL_PX = 6;
const PULL_OFF_PX = 14;

// a move the owner has left on, or null when every one is off (then it just sits)
export function pickPastime(off: readonly string[], roll = Math.random()): ChewyMood | null {
  const allowed = PASTIMES.filter(([mood]) => !off.includes(mood));
  const total = allowed.reduce((sum, [, weight]) => sum + weight, 0);
  let left = roll * total;
  for (const [mood, weight] of allowed) {
    left -= weight;
    if (left < 0) return mood;
  }
  return allowed.at(-1)?.[0] ?? null;
}

// two ways to nap; one a night, the same all night
const napFor = (now: Date): ChewyMood => (now.getDate() % 2 ? "curl" : "sleepy");

function stateFrom(badges: NavIndicators, now: Date): ChewyState {
  const busiest = Object.entries(badges).sort((a, b) => b[1].action - a[1].action)[0];
  return {
    waiting: Object.values(badges).reduce((sum, item) => sum + item.action, 0),
    waitingHref: busiest && busiest[1].action > 0 ? busiest[0] : null,
    receiptsDue: false,
    night: isQuiet(now),
  };
}

// Every strip of this pet downloaded once, while the browser is idle, so a new mood never shows an empty frame.
const preloaded = new Set<string>();
function preloadStrips(species: PetSettings["species"], christmas: boolean) {
  const set = `${species}|${christmas}`;
  if (preloaded.has(set)) return;
  preloaded.add(set);
  for (const mood of Object.keys(MOODS)) new Image().src = stripUrl(mood, species, christmas);
  void loadFlight().then((flight) => flight.preloadRides(christmas), () => undefined);
}

// what Chewy says, and where: the middle of Chewy and the room the bubble has, all measured from the left of the floor
type Bubble = { text: string; center: number; min: number; max: number };

export function ChewyPet({ role, badges, bubble = "above", canBeBig = false, className }: { role: Role; badges: NavIndicators; bubble?: "above" | "below"; canBeBig?: boolean; className?: string }) {
  const lang = useFlowLang();
  const { pet, christmas, openSettings } = usePet();
  // the latest settings, for timers that started earlier
  const petNow = useRef<PetSettings>(pet);
  useEffect(() => {
    petNow.current = pet;
  });
  const px = canBeBig && pet.size === "big" ? CHEWY_PX * 2 : CHEWY_PX;
  const floor = useRef<HTMLDivElement>(null);
  const walker = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  // where it stands now, for the timers
  const standing = useRef(0);
  useEffect(() => {
    standing.current = x;
  }, [x]);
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
  // off its floor: carried by someone, or on its way home. The flight is a little longer: the sleigh still has to leave
  const [away, setAway] = useState(false);
  const [flight, setFlight] = useState<number | null>(null);

  const state = stateFrom(badges, now);
  const says = chewySays(state, lang);
  // something to say, or asleep: Chewy stays put; otherwise it potters about now and then
  const settled = says.mood !== "idle";
  const mood: ChewyMood = purring ? "purr" : (activity ?? (says.mood === "sleepy" ? napFor(now) : says.mood));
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
    idle(() => preloadStrips(pet.species, christmas));
  }, [pet.species, christmas]);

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
  // the same as away, for timers
  const awayNow = useRef(false);
  async function speak(extra: Partial<QuipMoment> = {}) {
    const container = floor.current;
    const cat = walker.current;
    if (!container || !cat || !shown() || awayNow.current) return;
    quips.current ??= await import("@/lib/chewy-quips");
    const { pickQuip, quipText } = quips.current;
    const quip: Quip = pickQuip({ now: new Date(), role, waiting: state.waiting, night: state.night, species: petNow.current.species, ...extra }, recent.current);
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
    const every = TALK_EVERY[pet.chat];
    if (!awake || open || !pet.enabled || every === Infinity) return;
    let timer = window.setTimeout(function chatter() {
      // not over a dialog someone is using
      if (shown() && !document.querySelector("[role=dialog], [role=alertdialog]")) void speakNow.current();
      timer = window.setTimeout(chatter, nextBubbleIn() * every * (isQuiet(new Date()) ? 3 : 1));
    }, firstBubbleIn() * every);
    return () => window.clearTimeout(timer);
  }, [awake, open, pet.chat, pet.enabled]);

  // the menu and the bubble never show together
  useEffect(() => {
    if (open) setSaying(null);
  }, [open]);

  // a hop (and sometimes a cheer) for every celebration in the app
  useEffect(() => {
    const hop = () => {
      // a hop, or now and then a party
      if (Math.random() < 0.4) play("celebrate", moodMs("celebrate"));
      else play("happy", 1800);
      if (petNow.current.chat !== "never" && Math.random() < 0.5) void speakNow.current({ cheered: true });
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
  // stop where it is if it was walking
  function stopWalking() {
    if (!walker.current || activity !== "walk") return;
    setX(new DOMMatrixReadOnly(getComputedStyle(walker.current).transform).m41);
    setWalkMs(0);
    setActivity(null);
  }
  function purr() {
    window.clearTimeout(purrEnds.current);
    purrEnds.current = window.setTimeout(() => setPurring(false), PURR_AFTER_MS);
    if (purring) return;
    stopWalking();
    setPurring(true);
    stroke.current.pets += 1;
    // the first pet, then every third one, gets a word (unless its owner asked for quiet)
    if (stroke.current.pets % 3 === 1 && !open && pet.chat !== "never") void speak({ petted: true });
  }
  function onPointerMove(event: ReactPointerEvent) {
    follow(event);
    if (awayNow.current) return;
    if (hold.current.down && pulled(event)) return pickUp();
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
    skipClick.current = false;
    if (event.button === 0) {
      follow(event);
      pressed.current = { x: event.clientX, y: event.clientY };
      // its carried look in this pet's own colors, ready before it is needed
      for (const mood of ["held", "ride"]) petStrip(mood, pet, christmas).catch(() => undefined);
    }
    if (event.pointerType === "mouse") return;
    stroke.current = { ...stroke.current, distance: 0, x: event.clientX, y: event.clientY, at: event.timeStamp, held: false };
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      stroke.current.held = true;
      skipClick.current = true;
      purr();
    }, HOLD_MS);
  }
  function onPointerUp(event: ReactPointerEvent) {
    // leaving the pet with the button still down is not letting go
    if (event.type !== "pointerleave") follow(event);
    window.clearTimeout(holdTimer.current);
    if (awayNow.current) return;
    if (stroke.current.held) {
      stroke.current.held = false;
      purr();
    }
  }

  // ---------------------------------------------------------------- carrying
  // where the hand is, for the pet in the air; it is written here first, then by the pet in the air when it is caught again
  const hold = useRef<Hold>({ x: 0, y: 0, down: false });
  const pressed = useRef({ x: 0, y: 0 });
  function follow(event: ReactPointerEvent) {
    if (event.type === "pointerdown") {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      hold.current = { x: event.clientX, y: event.clientY, down: true };
    } else if (event.type === "pointermove") {
      if (hold.current.down) hold.current = { ...hold.current, x: event.clientX, y: event.clientY };
    } else hold.current = { ...hold.current, down: false };
  }
  function pulled(event: ReactPointerEvent) {
    if (event.pointerType === "mouse") return Math.hypot(event.clientX - pressed.current.x, event.clientY - pressed.current.y) > PULL_PX;
    const box = event.currentTarget.getBoundingClientRect();
    const off = Math.max(box.left - event.clientX, event.clientX - box.right, box.top - event.clientY, event.clientY - box.bottom);
    return off > PULL_OFF_PX;
  }
  function pickUp() {
    for (const timer of [holdTimer.current, purrEnds.current, moment.current, hush.current]) window.clearTimeout(timer);
    stroke.current.held = false;
    // the click that ends this press is not a tap
    skipClick.current = true;
    stopWalking();
    awayNow.current = true;
    setPurring(false);
    setActivity(null);
    setSaying(null);
    setOpen(false);
    setAway(true);
    setFlight((last) => (last ?? 0) + 1);
  }
  // the middle of its place on the floor, at its feet
  function floorSpot() {
    if (!shown() || !walker.current) return null;
    const box = walker.current.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.bottom };
  }
  function landed() {
    awayNow.current = false;
    setAway(false);
    play("happy", 1800);
    if (petNow.current.chat !== "never") void speakNow.current({ landed: true });
  }

  // the floor can shrink (a phone turned, a window narrowed): Chewy stays on it
  useEffect(() => {
    const keep = () => setX((at) => Math.min(at, Math.max(0, (floor.current?.clientWidth ?? 0) - px)));
    const watcher = new ResizeObserver(keep);
    if (floor.current) watcher.observe(floor.current);
    keep();
    return () => watcher.disconnect();
  }, [px, pet.enabled]);

  // left alone: sit a while, then do something, then sit again
  useEffect(() => {
    if (!awake || settled || open || purring || away || !pet.enabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const sit = () => {
      timer = window.setTimeout(next, (4000 + Math.random() * 6000) * SIT_FOR[petNow.current.energy]);
    };
    const next = () => {
      if (!shown()) return sit();
      const pastime = pickPastime(petNow.current.moves_off);
      if (!pastime) return sit();
      const room = Math.max(0, (floor.current?.clientWidth ?? 0) - px);
      if (pastime === "walk" && room >= 12) {
        // Set outside of setX: React may run what is given to setX twice, and each extra timer would start one more pet life.
        const from = standing.current;
        const to = Math.round(Math.random() * room);
        const ms = Math.max(600, Math.abs(to - from) * 28);
        setX(to);
        setFacingLeft(to < from);
        setWalkMs(ms);
        setActivity("walk");
        timer = window.setTimeout(() => {
          setActivity(null);
          sit();
        }, ms);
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
  }, [awake, settled, open, purring, away, pet.enabled, px]);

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
      <p className="font-semibold">{chewyHello(lang, pet.name, pet.species)}</p>
      <p className="mt-1 text-muted-foreground">{says.text}</p>
      {says.link ? (
        <Link closes href={says.link.href} onClick={() => setOpen(false)} className="tap-link mt-1 inline-block font-semibold underline underline-offset-4">
          {says.link.label}
        </Link>
      ) : null}
      <p className="mt-3 font-medium">{chewyAsk(lang)}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chewyHelps(role, lang).map((help) => (
          <Link closes key={help.href} href={help.href} onClick={() => setOpen(false)} className={chip}>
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
        <button
          type="button"
          className={chip}
          onClick={() => {
            setOpen(false);
            openSettings();
          }}
        >
          {lang === "en" ? `Customize ${pet.name}` : `Ayusin si ${pet.name}`}
        </button>
      </div>
    </>
  );

  // switched off by its owner: no pet, no floor (it comes back from the name menu)
  if (!pet.enabled) return null;

  return (
    <div ref={floor} className={cn("relative min-w-10 print:hidden", px > CHEWY_PX ? "h-20" : "h-10", className)}>
      <div
        ref={walker}
        className={cn("absolute bottom-0 left-0", away && "opacity-0")}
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
          onLostPointerCapture={onPointerUp}
          onContextMenu={(event) => event.preventDefault()}
          aria-expanded={open}
          aria-label={lang === "en" ? chewyHello("en", pet.name, pet.species).replace("Hi! I'm ", "").replace(".", "") : `Si ${pet.name}`}
          title={lang === "en" ? `${pet.name}. Tap to talk, stroke to pet, drag to carry` : `Si ${pet.name}. I-tap para kausapin, haplusin para alagaan, hilahin para buhatin`}
          // a finger on Chewy pets it; it does not scroll or select the page
          className="block touch-none select-none rounded-md outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Chewy mood={mood} christmas={christmas} flip={facingLeft && mood === "walk"} decorative className={px > CHEWY_PX ? "block size-20" : "block"} />
        </button>
      </div>
      {/* a little snow on its floor for the Christmas party */}
      {christmas ? <div aria-hidden className="chewy pointer-events-none absolute inset-x-0 bottom-0 h-[10px] bg-[url(/chewy/christmas/snow.png)] bg-[length:120px_10px] !bg-repeat-x" /> : null}

      {flight !== null ? (
        <PetFlight
          key={flight}
          pet={pet}
          christmas={christmas}
          px={px}
          lang={lang}
          hold={hold}
          home={floorSpot}
          onPointer={follow}
          onLanded={landed}
          onGone={() => setFlight(null)}
        />
      ) : null}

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
          aria-label={pet.name}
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
