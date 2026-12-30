"use client";

import { useSyncExternalStore } from "react";

import { useMessages } from "@/i18n/client";
import { ACCENT_COOKIE, ACCENT_DOTS, ACCENTS, readAccent, type Accent } from "@/lib/look";
import { cn } from "@/lib/utils";

const CHANGED = "pcf-accent-changed";
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
};
const current = () => readAccent(document.documentElement.dataset.accent);

function pick(accent: Accent) {
  document.documentElement.dataset.accent = accent;
  document.cookie = `${ACCENT_COOKIE}=${accent}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(CHANGED));
}

export function AccentPicker({ className }: { className?: string }) {
  const m = useMessages().shell.accent;
  const chosen = useSyncExternalStore(subscribe, current, () => null);
  return (
    <div role="group" aria-label={m.label} className={cn("flex items-center", className)}>
      {ACCENTS.map((accent) => (
        <button
          key={accent}
          type="button"
          aria-pressed={chosen === accent}
          aria-label={m.names[accent]}
          title={m.names[accent]}
          onClick={() => pick(accent)}
          className={cn("grid size-8 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50", chosen === accent && "ring-2 ring-foreground ring-inset")}
        >
          <span aria-hidden className="size-4.5 rounded-full dark:ring-1 dark:ring-white/45" style={{ background: ACCENT_DOTS[accent] }} />
        </button>
      ))}
    </div>
  );
}
