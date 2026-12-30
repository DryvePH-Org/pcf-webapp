"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { PageSkeleton, RowsSkeleton } from "@/components/shared/page-skeleton";
import { pathOf, useGoing } from "@/lib/going";
import { cn } from "@/lib/utils";

/**
 * Shows a skeleton over what is about to be replaced. `page` is the whole page, when another page was asked for; `list`
 * is the part of this page that a tab, a filter or a search changes. What was there stays underneath, unseen, so the
 * page keeps its height and going back returns to the same spot.
 */
export function LoadingArea({ kind = "list", className, children }: { kind?: "page" | "list"; className?: string; children: ReactNode }) {
  const pathname = usePathname();
  const to = useGoing();
  const target = to ? pathOf(to) || pathname : null;
  const on = target !== null && (kind === "page" ? target !== pathname : target === pathname);
  const area = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  // someone who scrolled down sees the skeleton where they are looking
  useLayoutEffect(() => {
    if (!on || !area.current) return;
    setTop(Math.max(0, (kind === "page" ? 72 : 150) - area.current.getBoundingClientRect().top));
  }, [on, kind]);
  return (
    <div ref={area} className={cn("relative", on && "min-h-80 overflow-hidden")} aria-busy={on || undefined}>
      {on ? (
        <div className="absolute inset-x-0 z-10 print:hidden" style={{ top }}>
          {kind === "page" ? <PageSkeleton path={target} /> : <RowsSkeleton />}
        </div>
      ) : null}
      <div className={cn(className, on && "invisible")}>{children}</div>
    </div>
  );
}
