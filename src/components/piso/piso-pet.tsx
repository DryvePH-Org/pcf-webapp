"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { FlowSteps, useFlowLang } from "@/components/dashboard/flow-card";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { pisoSays, type PisoState } from "@/lib/piso";
import { isQuiet } from "@/lib/quiet-hours";
import { cn } from "@/lib/utils";

import { PISO_HAPPY_EVENT } from "./celebrate";
import { Piso, type PisoMood } from "./piso";

// Piso lives here: a strip of floor in the app's frame (the bottom of the sidebar, or the phone's top bar). It walks
// about, sits, naps at night, sits up with a "!" when something waits for you, and hops when you finish something.
// Tap it for what it has to say and for "How it works".
const PISO_PX = 40;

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
  const [walking, setWalking] = useState(false);
  const [happy, setHappy] = useState(false);
  const [open, setOpen] = useState(false);
  const [flow, setFlow] = useState(false);
  const [now, setNow] = useState(() => new Date());
  // measured when the bubble opens, to keep it inside the floor
  const [floorWidth, setFloorWidth] = useState(240);

  const says = pisoSays(stateFrom(badges, now), lang);
  // something to say, or asleep: Piso stays put; otherwise it strolls about now and then
  const settled = says.mood !== "idle";
  const mood: PisoMood = happy ? "happy" : walking ? "walk" : says.mood;

  // the clock decides when it is night
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // a hop for every celebration in the app
  useEffect(() => {
    let timer = 0;
    const hop = () => {
      setHappy(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHappy(false), 1800);
    };
    window.addEventListener(PISO_HAPPY_EVENT, hop);
    return () => {
      window.removeEventListener(PISO_HAPPY_EVENT, hop);
      window.clearTimeout(timer);
    };
  }, []);

  // a stroll: sit a while, walk somewhere along the floor, sit again
  useEffect(() => {
    if (settled || open || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let timer = 0;
    const sit = () => {
      timer = window.setTimeout(stroll, 5000 + Math.random() * 7000);
    };
    const stroll = () => {
      if (cancelled) return;
      const room = Math.max(0, (floor.current?.clientWidth ?? 0) - PISO_PX);
      if (room < 8) return sit();
      setX((from) => {
        const to = Math.round(Math.random() * room);
        const ms = Math.max(600, Math.abs(to - from) * 28);
        setFacingLeft(to < from);
        setWalkMs(ms);
        setWalking(true);
        timer = window.setTimeout(() => {
          setWalking(false);
          sit();
        }, ms);
        return to;
      });
    };
    sit();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setWalking(false);
    };
  }, [settled, open]);

  return (
    <div ref={floor} className={cn("relative h-10 min-w-0 print:hidden", className)}>
      <button
        type="button"
        onClick={() => {
          setFloorWidth(floor.current?.clientWidth ?? 240);
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={lang === "en" ? "Piso the cat: what it has to say" : "Si Piso: ang sasabihin niya"}
        className="absolute bottom-0 left-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ transform: `translateX(${x}px)`, transition: `transform ${walking ? walkMs : 0}ms linear` }}
      >
        <Piso mood={mood} flip={facingLeft} decorative />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Piso"
          className={cn(
            "absolute z-50 w-60 rounded-2xl border bg-popover p-3 text-sm text-popover-foreground shadow-lg",
            bubble === "above" ? "bottom-full mb-2" : "top-full mt-2",
          )}
          style={{ left: Math.max(0, Math.min(x - 16, floorWidth - 240)) }}
        >
          <p className="font-medium">{says.text}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {says.link ? (
              <Link href={says.link.href} onClick={() => setOpen(false)} className="tap-link font-semibold underline underline-offset-4">
                {says.link.label}
              </Link>
            ) : null}
            <button
              type="button"
              className="tap-link underline underline-offset-4"
              onClick={() => {
                setOpen(false);
                setFlow(true);
              }}
            >
              {lang === "en" ? "How it works" : "Paano ito gumagana"}
            </button>
          </div>
        </div>
      ) : null}

      <ResponsiveDialog open={flow} onOpenChange={setFlow} title={lang === "en" ? "How it works" : "Paano ito gumagana"}>
        <FlowSteps role={role} />
      </ResponsiveDialog>
    </div>
  );
}
