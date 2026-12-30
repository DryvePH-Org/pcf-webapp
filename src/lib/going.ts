"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useLayoutEffect, useState, useSyncExternalStore, useTransition } from "react";

// Where the person is going, from the tap until the new page starts to show. The app answers the tap at once (the menu
// moves, a skeleton of the next page appears) instead of leaving the old page there while the server works.

type Going = { href: string };
let going: Going | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Says that a page was asked for. Call what it returns when the page is there, or the tap was given up. */
export function startGoing(href: string): () => void {
  const mine: Going = { href };
  going = mine;
  tell();
  return () => {
    if (going !== mine) return; // a later tap took over
    going = null;
    tell();
  };
}

export const pathOf = (href: string) => href.split(/[?#]/)[0];

let opened: string | null = null;

/** Remembers that a page is opened by a tap, so its skeleton starts at the top (Back and a reload keep their place). */
export function noteOpened(href: string) {
  opened = pathOf(href);
}

/** Once per tap: whether the page now showing was opened by one. */
export function wasJustOpened(path: string) {
  const yes = opened === path;
  if (yes) opened = null;
  return yes;
}

/** The address on its way, or null. */
export const useGoing = () => useSyncExternalStore(subscribe, () => going?.href ?? null, () => null);

/** The page to show as open in the menus: the one on its way, or the one that is there. */
export function useWhere() {
  const pathname = usePathname();
  const to = useGoing();
  return to ? pathOf(to) || pathname : pathname;
}

export type Go = (to: string, options?: { scroll?: boolean }) => void;

/** The page frame's own way to go somewhere. A link that disappears when tapped (in a menu or a bubble that closes) uses it. */
export const GoContext = createContext<Go | null>(null);

/** router.push for filters and searches, with the same answer to the tap as a link. */
export function useGo(): Go {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [href, setHref] = useState("");
  useLayoutEffect(() => (pending && href ? startGoing(href) : undefined), [pending, href]);
  return useCallback(
    (to: string, options?: { scroll?: boolean }) => {
      setHref(to);
      if (options?.scroll !== false) noteOpened(to);
      start(() => router.push(to, options));
    },
    [router],
  );
}
