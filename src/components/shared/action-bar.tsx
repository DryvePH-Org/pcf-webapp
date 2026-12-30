"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const inSight = new Set<Element>();

/**
 * For the bar that keeps a form's main buttons on screen: give it `ref={stepAside}`. On a phone two bars would eat the
 * screen, so while this one is in sight the bottom menu steps aside (bottom-tab-bar.tsx); it is back as soon as the bar
 * scrolls away or the form is left.
 */
export function stepAside(element: HTMLElement | null) {
  if (!element) return;
  const tell = (shown: boolean) => {
    if (shown) inSight.add(element);
    else inSight.delete(element);
    document.documentElement.toggleAttribute("data-action-bar", inSight.size > 0);
  };
  const observer = new IntersectionObserver((entries) => tell(entries[entries.length - 1].isIntersecting));
  observer.observe(element);
  return () => {
    observer.disconnect();
    tell(false);
  };
}

// where such a bar sticks: at the bottom of a phone, in the place of the menu
export const barPlace = "sticky bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-[41] lg:bottom-4";

// The main buttons of a form (Submit, Approve, Release cash) stay on screen while the form scrolls. It follows the form in
// the page, so the last field is never hidden under it. Keep it to one or two low rows: on a phone it covers the form.
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div ref={stepAside} className={cn(barPlace, "rounded-2xl border bg-card p-2.5 shadow-[0_4px_20px_#0000001f] sm:p-4 print:hidden", className)}>
      {children}
    </div>
  );
}
