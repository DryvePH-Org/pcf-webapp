"use client";

import { useState } from "react";
import Link from "@/components/shared/link";
import { ChevronRight, MoreHorizontal } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AccentPicker } from "@/components/layout/accent-picker";
import { ThemeButton } from "@/components/layout/theme-switch";
import { NavPills, NavDot } from "@/components/layout/nav-pills";
import { useMessages } from "@/i18n/client";
import type { NavIndicators } from "@/lib/nav-indicators";
import { isItemActive, itemIndicator, type NavItem } from "@/lib/navigation";
import { useWhere } from "@/lib/going";
import { cn } from "@/lib/utils";

const TAB = "flex h-full w-full min-w-0 flex-col items-center justify-center gap-1 rounded-2xl text-[11px] font-semibold max-[359px]:text-[10px] max-[359px]:tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
const tone = (active: boolean) => (active ? "bg-foreground text-background" : "text-muted-foreground");

// A white bar that floats above the page, with the page you are on as a black pill. It makes room for a form's own bar (action-bar.tsx).
export function BottomTabBar({
  primary,
  overflow,
  badges = {},
}: {
  primary: NavItem[];
  overflow: NavItem[];
  badges?: NavIndicators;
}) {
  const pathname = useWhere();
  const [moreOpen, setMoreOpen] = useState(false);
  const m = useMessages().shell;

  return (
    <nav
      aria-label={m.primaryNav}
      className="fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-lg rounded-[1.4rem] bg-card p-1.5 shadow-[0_8px_30px_#0000002b] ring-1 ring-foreground/5 transition-[transform,visibility] duration-200 motion-reduce:transition-none [html[data-action-bar]_&]:invisible [html[data-action-bar]_&]:translate-y-24 lg:hidden print:hidden"
    >
      <ul className="flex h-13 gap-0.5">
        {primary.map((item) => {
          const active = isItemActive(pathname, item);
          return (
            <li key={item.id} className="min-w-0 flex-1">
              <Link href={item.href} aria-current={active ? "page" : undefined} className={cn(TAB, tone(active))}>
                <span className="relative">
                  <item.icon className="size-5" aria-hidden />
                  <NavDot indicator={itemIndicator(item, badges)} className="absolute -top-1 -right-1.5" />
                </span>
                <span className="max-w-full truncate px-0.5 max-[359px]:px-0 max-[359px]:tracking-tighter">{m.menuShort[item.id] ?? m.menu[item.id]}</span>
              </Link>
            </li>
          );
        })}

        {overflow.length > 0 ? (
          <li className="min-w-0 flex-1">
            <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
              <SheetTrigger render={<button type="button" className={cn(TAB, tone(overflow.some((item) => isItemActive(pathname, item))))} />}>
                <span className="relative">
                  <MoreHorizontal className="size-5" aria-hidden />
                  <NavDot indicator={itemIndicator(overflow, badges)} className="absolute -top-1 -right-1.5" />
                </span>
                {m.more}
              </SheetTrigger>
              <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto overscroll-contain rounded-t-3xl">
                <SheetHeader>
                  <SheetTitle>{m.more}</SheetTitle>
                  <SheetDescription className="sr-only">{m.moreHint}</SheetDescription>
                </SheetHeader>
                <div className="grid min-h-0 gap-2 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                  {overflow.map((item) => (
                    <Link
                      closes
                      key={item.id}
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      aria-current={isItemActive(pathname, item) ? "page" : undefined}
                      className="flex min-h-14 items-center gap-3 rounded-2xl bg-background px-3 text-[15px] font-semibold"
                    >
                      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand-text"><item.icon className="size-4.5" /></span>
                      {m.menu[item.id]}
                      <NavPills indicator={itemIndicator(item, badges)} />
                      <ChevronRight className={cn("size-4 text-muted-foreground", !itemIndicator(item, badges) && "ml-auto")} aria-hidden />
                    </Link>
                  ))}
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <AccentPicker />
                    <ThemeButton />
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
