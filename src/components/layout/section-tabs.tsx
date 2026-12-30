"use client";

import Link from "@/components/shared/link";
import { useEffect, useRef } from "react";

import { NavPills } from "@/components/layout/nav-pills";
import { useMessages } from "@/i18n/client";
import type { NavIndicators } from "@/lib/nav-indicators";
import { sectionTabsFor } from "@/lib/navigation";
import type { Role } from "@/lib/permissions";
import { useWhere } from "@/lib/going";
import { cn } from "@/lib/utils";

// The pages of one menu entry, side by side above the page. Detail pages do not show them: they have their own way back.
export function SectionTabs({ role, badges }: { role: Role; badges: NavIndicators }) {
  const pathname = useWhere();
  const m = useMessages().shell;
  const item = sectionTabsFor(role, pathname);
  const active = useRef<HTMLAnchorElement>(null);
  const row = useRef<HTMLElement>(null);
  // on a phone the row scrolls sideways: bring the open page into view (only the row moves, never the page)
  useEffect(() => {
    if (!row.current || !active.current) return;
    row.current.scrollLeft = active.current.offsetLeft - (row.current.clientWidth - active.current.offsetWidth) / 2;
  }, [pathname, badges]); // the counts come in later and make the row wider
  if (!item) return null;
  return (
    <nav ref={row} aria-label={m.menu[item.id]} className="relative -mx-4 mb-5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0 print:hidden">
      <ul className="flex w-max gap-2">
        {item.pages.map((page) => {
          const open = page.href === pathname;
          return (
            <li key={page.href}>
              <Link
                ref={open ? active : undefined}
                href={page.href}
                aria-current={open ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11",
                  open ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent",
                )}
              >
                {m.nav[page.href] ?? page.label}
                <NavPills indicator={badges[page.href]} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
