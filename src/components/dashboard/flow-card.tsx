"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { ROLE_FLOW, type Lang } from "@/lib/flow-text";
import type { Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";

const KEY = "pcf:flow-lang";
const listeners = new Set<() => void>();
const readLang = (): Lang => {
  try {
    return window.localStorage.getItem(KEY) === "tl" ? "tl" : "en";
  } catch {
    return "en";
  }
};
function setLang(lang: Lang) {
  try {
    window.localStorage.setItem(KEY, lang);
  } catch {
    // the choice is only kept for this visit
  }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useFlowLang = () => useSyncExternalStore(subscribe, readLang, () => "en" as Lang);

export function LangToggle() {
  const lang = useFlowLang();
  return (
    <div className="flex rounded-full border p-0.5 text-xs" role="group" aria-label="Language">
      {(["en", "tl"] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={lang === option}
          onClick={() => setLang(option)}
          className={cn("rounded-full px-3 py-1 font-medium", lang === option ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
        >
          {option === "en" ? "English" : "Tagalog"}
        </button>
      ))}
    </div>
  );
}

// The person's own part of the flow at a glance, in English or Tagalog (the choice is remembered on this device).
// Chewy's "How it works" button opens it.
export function FlowSteps({ role, current = null }: { role: Role; current?: number | null }) {
  const lang = useFlowLang();
  const flow = ROLE_FLOW[role];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{flow.title[lang]}</p>
        <LangToggle />
      </div>
      <ol className="grid gap-2">
        {flow.steps.map((step, index) => (
          <li
            key={step.en}
            aria-current={current === index ? "step" : undefined}
            className={cn(
              "flex items-start gap-2 rounded-lg border p-2.5 text-sm",
              current === index ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100" : "bg-muted/30",
            )}
          >
            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", current === index ? "bg-amber-500 text-white" : "bg-background ring-1 ring-border")}>
              {index + 1}
            </span>
            <span>
              {step[lang]}
              {current === index ? <span className="mt-1 block text-xs font-semibold">{lang === "en" ? "You are here" : "Nandito ka"}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      <Link href="/flow" className="tap-link inline-block text-sm underline underline-offset-4">
        {lang === "en" ? "See the whole flow" : "Tingnan ang buong proseso"}
      </Link>
    </div>
  );
}
