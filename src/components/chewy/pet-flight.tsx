"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import { HELD, quipText } from "@/lib/chewy-quips";
import type { Lang } from "@/lib/flow-text";
import type { PetSettings } from "@/lib/pet";
import { chooseRide, type Ride } from "@/lib/pet-rides";

import { Chewy, type ChewyMood } from "./chewy";
import RIDES from "./rides.json";

// The pet while it is off its floor: carried by someone's hand over the whole app, then on its ride home (see
// lib/pet-rides.ts for which one). It is drawn over the page and only the pet itself takes a touch, so it can be caught
// again on the way. This file loads after the page, and its frame loop runs only while a pet is in the air. People who
// ask their device for less motion can carry the pet too; let go, it is simply home.

// where the hand is; the pet on the floor and the one in the air both write it
export type Hold = { x: number; y: number; down: boolean };
type Point = { x: number; y: number };
type Art = keyof typeof RIDES;

// one pixel of the pictures the pets are drawn in: 20 across
const GRID = 20;
const SPARKS = ["#ffcf4d", "#d62839", "#26925a", "#48a0f4", "#ffe9a8"];
const FOR_SEASON: Record<"christmas" | "everyday", Art[]> = { christmas: ["parol", "sleigh", "deer", "cane"], everyday: ["balloon", "car"] };
const artUrl = (name: Art) => `/chewy/rides/${name}.png`;

export function preloadRides(christmas: boolean) {
  for (const name of FOR_SEASON[christmas ? "christmas" : "everyday"]) new Image().src = artUrl(name);
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const curve = (a: number, c: number, b: number, t: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * c + t * t * b;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const inOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const slowDown = (t: number) => 1 - (1 - t) ** 3;
const speedUp = (t: number) => t * t;
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const pick = <T,>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)];

// a ride stops with this when the pet is caught, or the page goes
class Stopped extends Error {}
type Job = { start: number; ms: number; step: (t: number) => void; done: () => void; stop: (why: Error) => void; trip: number | null };

type Parts = { layer: HTMLElement; back: HTMLElement; front: HTMLElement; pet: HTMLElement; bubble: HTMLElement };
type Options = {
  px: number;
  christmas: boolean;
  quiet: boolean;
  hold: RefObject<Hold>;
  home: () => Point | null;
  setMood: (mood: ChewyMood) => void;
  line: () => string | null;
  onLanded: () => void;
  onGone: () => void;
};

// Runs one outing from the moment the pet is lifted; returns how to stop it.
function startOuting({ layer, back, front, pet, bubble }: Parts, { px, christmas, quiet, hold, home, setMood, line, onLanded, onGone }: Options): () => void {
  const unit = px / GRID;
  // the rides next to a big pet are a little smaller than its own pixels, so they fit a small window
  const k = unit > 2 ? 3 : 2;
  // the middle of the pet's feet
  const at = { x: hold.current.x, y: hold.current.y, turn: 0, size: 1, pivot: 35 };
  const jobs = new Set<Job>();
  let state: "held" | "riding" | "home" = "held";
  let trip = 0;
  let swing = 0;
  let speed = 0;
  let frame = 0;

  const tween = (ms: number, step: (t: number) => void) =>
    new Promise<void>((done, stop) => jobs.add({ start: performance.now(), ms, step, done, stop, trip }));
  // something that finishes on its own after the pet is home: a sleigh flying off, a spark
  const loose = (ms: number, step: (t: number) => void, done: () => void) => jobs.add({ start: performance.now(), ms, step, done, stop: done, trip: null });

  function add(parent: HTMLElement, style: Partial<CSSStyleDeclaration> = {}) {
    const el = document.createElement("div");
    Object.assign(el.style, { position: "absolute", left: "0", top: "0" }, style);
    parent.append(el);
    return el;
  }
  function art(parent: HTMLElement, name: Art, style: Partial<CSSStyleDeclaration> = {}) {
    const { w, h, frames, ms } = RIDES[name];
    const el = add(parent, {
      width: `${w * k}px`,
      height: `${h * k}px`,
      backgroundImage: `url(${artUrl(name)})`,
      backgroundSize: `${frames * 100}% 100%`,
      ...(frames > 1 ? { animation: `chewy-play ${ms}ms steps(${frames}, jump-none) infinite` } : {}),
      ...style,
    });
    el.className = "chewy";
    return el;
  }
  function spark(x: number, y: number, dx = 0, dy = 0, life = 700) {
    const size = `${pick([1, 1, 2]) * Math.max(2, unit / 2)}px`;
    const el = add(front, { width: size, height: size, background: pick(SPARKS) });
    loose(life, (t) => {
      el.style.transform = `translate(${x + dx * t}px, ${y + dy * t + 60 * t * t}px)`;
      el.style.opacity = String(1 - t);
    }, () => el.remove());
  }
  function burst(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const far = 30 + Math.random() * 60;
      spark(x, y, Math.cos(angle) * far, Math.sin(angle) * far - 30, 600 + Math.random() * 500);
    }
  }
  function place() {
    pet.style.transformOrigin = `50% ${at.pivot}%`;
    pet.style.transform = `translate(${at.x - px / 2}px, ${at.y - px}px) rotate(${at.turn}deg) scale(${at.size})`;
    pet.style.visibility = state === "home" ? "hidden" : "visible";
    const wide = bubble.offsetWidth;
    const above = at.y - px * 1.3 - bubble.offsetHeight - 6;
    bubble.style.transform = `translate(${clamp(at.x - wide / 2, 8, Math.max(8, layer.clientWidth - wide - 8))}px, ${above > 8 ? above : at.y + 10}px)`;
  }
  function say(text: string | null) {
    bubble.textContent = text;
    bubble.style.visibility = text ? "visible" : "hidden";
  }

  // ---------------------------------------------------------------- the rides
  async function hop(to: Point) {
    const from = { ...at };
    setMood("happy");
    await tween(380, (t) => {
      at.x = mix(from.x, to.x, t);
      at.y = mix(from.y, to.y, t) - Math.sin(t * Math.PI) * 30;
    });
  }

  // hanging from a parol, or from a balloon
  async function float(to: Point, name: "parol" | "balloon") {
    const { w, h } = RIDES[name];
    const from = { ...at };
    // how far the picture reaches down past the top of the pet's head: a parol's tassels fall on both sides of it
    const over = (name === "parol" ? 10 : 2) * k;
    const el = art(back, name, { transformOrigin: "50% 100%" });
    const hang = (x: number, y: number, size = 1, up = 0, seen = 1) => {
      el.style.transform = `translate(${x - (w * k) / 2}px, ${y - 17 * unit - h * k + over - up}px) rotate(${at.turn}deg) scale(${size})`;
      el.style.opacity = String(seen);
    };
    setMood("held");
    await tween(300, (t) => {
      at.y = mix(from.y, from.y + 16, t);
      hang(at.x, at.y, overshoot(t));
    });
    setMood("ride");
    const top = at.y;
    let count = 0;
    await tween(Math.min(3800, 1500 + Math.hypot(to.x - from.x, to.y - top) * 3.2), (t) => {
      const go = inOut(t);
      const sway = Math.sin(t * Math.PI * 4) * (1 - t);
      at.x = mix(from.x, to.x, go) + sway * 16;
      at.y = mix(top, to.y, go) - Math.sin(t * Math.PI) * 22;
      at.turn = -sway * 7;
      hang(at.x, at.y);
      if (name === "parol" && ++count % 9 === 0) spark(at.x + (Math.random() - 0.5) * w * k * 0.8, at.y - 19 * unit - h * k * 0.4, 0, 26, 900);
    });
    at.turn = 0;
    loose(1100, (t) => hang(to.x + t * 24, to.y, 1, speedUp(t) * 180, 1 - t), () => el.remove());
  }

  // caught in mid air by the sleigh, or by a little car
  async function fetched(to: Point, name: "sleigh" | "car") {
    const from = { ...at };
    const way = to.x >= from.x ? 1 : -1;
    // the seat is the middle of the group: the sleigh is around it, the reindeer ahead
    const group = add(front);
    if (name === "sleigh") {
      add(group, { left: `${11 * k}px`, top: `${-7 * k}px`, width: `${10 * k}px`, height: `${k}px`, background: SPARKS[0] });
      art(group, "deer", { left: `${18 * k}px`, top: `${-15 * k}px` });
    }
    art(group, name, { left: `${-11 * k}px`, top: `${-11 * k}px` });
    const drive = (x: number, y: number, tilt: number) => {
      group.style.transform = `translate(${x}px, ${y}px) scaleX(${way}) rotate(${tilt}deg)`;
    };
    const start = from.x - way * (layer.clientWidth * 0.5 + 160);
    const meet = from.y + Math.min(46, Math.max(0, layer.clientHeight - from.y - 10));
    setMood("held");
    await tween(850, (t) => {
      const x = mix(start, from.x, slowDown(t));
      const y = meet - Math.sin((1 - t) * 1.6) * 70;
      at.y = mix(from.y, meet - 3 * k, speedUp(t));
      at.turn = Math.sin(t * 9) * 8;
      drive(x, y, mix(12, 0, t));
      if (Math.random() < 0.4) spark(x - way * 30, y);
    });
    setMood("happy");
    burst(at.x, at.y, 10);
    const high = Math.max(px * 0.8, Math.min(meet, to.y) - 120);
    await tween(Math.min(2400, 1000 + Math.hypot(to.x - from.x, to.y - meet) * 1.7), (t) => {
      const go = inOut(t);
      const x = curve(from.x, (from.x + to.x) / 2, to.x, go);
      const y = curve(meet, high, to.y, go);
      const tilt = clamp((curve(meet, high, to.y, Math.min(1, go + 0.02)) - y) * 2.4, -14, 14);
      at.x = x;
      at.y = y - 3 * k;
      at.turn = way * tilt;
      drive(x, y, tilt);
      if (Math.random() < 0.6) spark(x - way * 14 * k, y - 2 * k, -way * 30, 10, 800);
    });
    at.turn = 0;
    const away = to.x + way * (layer.clientWidth + 200);
    loose(1200, (t) => drive(mix(to.x, away, speedUp(t)), to.y - speedUp(t) * 220, -10), () => group.remove());
  }

  // down a string of lights, on a candy cane
  async function slide(to: Point) {
    const from = { ...at };
    const up = 19 * unit + 6 * k;
    const [ax, ay, bx, by] = [from.x, Math.max(8, from.y - up), to.x, to.y - up];
    const [cx, cy] = [(ax + bx) / 2, (ay + by) / 2 + 50];
    const out = bx >= ax ? -1 : 1;
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    Object.assign(svg.style, { position: "absolute", inset: "0", width: "100%", height: "100%", overflow: "visible" });
    const wire = document.createElementNS(NS, "path");
    wire.setAttribute("d", `M${ax + out * 40} ${ay - 26} L${ax} ${ay} Q${cx} ${cy} ${bx} ${by} L${bx - out * 26} ${by + 4}`);
    wire.setAttribute("fill", "none");
    wire.setAttribute("stroke", "#1f7a48");
    wire.setAttribute("stroke-width", String(k));
    svg.append(wire);
    back.append(svg);
    const length = wire.getTotalLength();
    wire.style.strokeDasharray = String(length);
    const bulbs: { el: SVGRectElement; along: number }[] = [];
    // on a wide window the bulbs stand further apart, so there are never more than 60
    for (let along = 14; along < length; along += Math.max(22, length / 60)) {
      const point = wire.getPointAtLength(along);
      const el = document.createElementNS(NS, "rect");
      for (const [key, value] of Object.entries({ x: point.x - k * 1.5, y: point.y + k * 0.5, width: k * 3, height: k * 4 })) el.setAttribute(key, String(value));
      svg.append(el);
      bulbs.push({ el, along });
    }
    const glow = () => {
      const step = Math.floor(performance.now() / 220);
      bulbs.forEach(({ el }, i) => el.setAttribute("fill", SPARKS[(i + step) % 4]));
    };
    const cane = art(back, "cane");
    const hook = () => {
      cane.style.transform = `translate(${at.x - 3 * k}px, ${at.y - up - 2 * k}px)`;
    };
    setMood("held");
    await tween(480, (t) => {
      glow();
      wire.style.strokeDashoffset = String(length * (1 - t));
      for (const { el, along } of bulbs) el.style.opacity = along < length * t ? "1" : "0";
      at.y = mix(from.y, ay + up, t);
      hook();
    });
    setMood("ride");
    at.pivot = 0;
    let count = 0;
    await tween(Math.min(2200, 900 + Math.hypot(bx - ax, by - ay) * 1.5), (t) => {
      const go = inOut(t);
      glow();
      at.x = curve(ax, cx, bx, go);
      at.y = curve(ay, cy, by, go) + up;
      at.turn = out * Math.sin(t * Math.PI) * 16;
      hook();
      if (++count % 4 === 0) spark(at.x, at.y - up);
    });
    cane.remove();
    loose(900, (t) => {
      glow();
      svg.style.opacity = String(1 - t);
    }, () => svg.remove());
  }

  const rides: Record<Ride, (to: Point) => Promise<void>> = {
    hop,
    parol: (to) => float(to, "parol"),
    balloon: (to) => float(to, "balloon"),
    sleigh: (to) => fetched(to, "sleigh"),
    car: (to) => fetched(to, "car"),
    lights: slide,
  };

  // ---------------------------------------------------------------- held, let go, caught, home
  function clear() {
    back.replaceChildren();
    front.replaceChildren();
    Object.assign(at, { turn: 0, size: 1, pivot: 100 });
  }
  function lift() {
    trip += 1;
    clear();
    state = "held";
    at.pivot = 35;
    swing = speed = 0;
    at.x = hold.current.x;
    setMood("held");
    say(line());
  }
  function land() {
    if (state === "home") return;
    state = "home";
    say(null);
    const to = home();
    if (to && !quiet) burst(to.x, to.y - px / 2, 12);
    onLanded();
  }
  async function letGo() {
    trip += 1;
    state = "riding";
    say(null);
    Object.assign(at, { turn: 0, pivot: 100 });
    const to = home();
    if (!to || quiet) return land();
    try {
      await rides[chooseRide(at, to, hold.current.y / layer.clientHeight, christmas)](to);
      land();
    } catch (why) {
      if (!(why instanceof Stopped)) throw why;
    }
  }

  function tick(time: number) {
    if (state === "held") {
      if (!hold.current.down) void letGo();
      else {
        const x = clamp(hold.current.x, px * 0.4, layer.clientWidth - px * 0.4);
        // held by the scruff: the hand is near the top of its head
        const y = clamp(hold.current.y + 0.85 * px, px, layer.clientHeight - 4);
        speed = (speed + (x - at.x) * 0.35) * 0.82;
        swing += (speed * 0.9 - swing) * 0.2;
        Object.assign(at, { x, y, turn: quiet ? 0 : clamp(swing, -38, 38) });
      }
    } else if (state === "riding" && hold.current.down) lift();
    for (const job of [...jobs]) {
      if (job.trip !== null && job.trip !== trip) {
        jobs.delete(job);
        job.stop(new Stopped());
        continue;
      }
      const t = clamp((time - job.start) / job.ms, 0, 1);
      job.step(t);
      if (t === 1) {
        jobs.delete(job);
        job.done();
      }
    }
    place();
    // home, and the last spark is out
    if (state === "home" && jobs.size === 0) return onGone();
    frame = requestAnimationFrame(tick);
  }

  // a turned phone or a resized window moves the floor: go straight home
  const resized = () => {
    if (state !== "riding") return;
    trip += 1;
    clear();
    land();
  };
  window.addEventListener("resize", resized);
  lift();
  frame = requestAnimationFrame(tick);
  return () => {
    window.removeEventListener("resize", resized);
    cancelAnimationFrame(frame);
    trip += 1;
    jobs.clear();
    clear();
  };
}

type Props = {
  pet: PetSettings;
  christmas: boolean;
  px: number;
  lang: Lang;
  hold: RefObject<Hold>;
  // where its feet belong on the floor, in the window; null when that floor is not on screen
  home: () => Point | null;
  onPointer: (event: ReactPointerEvent) => void;
  onLanded: () => void;
  onGone: () => void;
};

export default function PetFlight({ pet, christmas, px, lang, hold, home, onPointer, onLanded, onGone }: Props) {
  const [mood, setMood] = useState<ChewyMood>("held");
  const layer = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!layer.current || !back.current || !front.current || !body.current || !bubble.current) return;
    return startOuting(
      { layer: layer.current, back: back.current, front: front.current, pet: body.current, bubble: bubble.current },
      {
        px, christmas, hold, home, setMood, onLanded, onGone,
        quiet: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        line: () => (pet.chat === "never" ? null : quipText(pick(HELD), lang)),
      },
    );
    // one outing from beginning to end, with everything as it was when the pet was lifted
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div ref={layer} aria-hidden data-pet-flight className="pointer-events-none fixed inset-0 z-50 overflow-hidden print:hidden">
      <div ref={back} />
      <div
        ref={body}
        className="pointer-events-auto absolute top-0 left-0 cursor-grab touch-none select-none [-webkit-touch-callout:none] active:cursor-grabbing"
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerUp={onPointer}
        onPointerCancel={onPointer}
        onLostPointerCapture={onPointer}
        onContextMenu={(event) => event.preventDefault()}
      >
        <Chewy mood={mood} pet={pet} christmas={christmas} decorative className={px > 40 ? "block size-20" : "block"} />
      </div>
      <div ref={front} />
      <div ref={bubble} className="invisible absolute top-0 left-0 w-max max-w-52 rounded-xl border bg-popover px-2.5 py-1.5 text-xs leading-snug text-popover-foreground shadow-md" />
    </div>,
    document.body,
  );
}
