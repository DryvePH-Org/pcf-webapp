"use client";

import Link from "@/components/shared/link";
import { AccentPicker } from "@/components/layout/accent-picker";
import { PcfLogo } from "@/components/layout/pcf-logo";
import { ChewyPet } from "@/components/chewy/chewy-pet";

import { NavPills } from "@/components/layout/nav-pills";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ThemeButton } from "@/components/layout/theme-switch";
import { UserMenu } from "@/components/layout/user-menu";
import { useMessages } from "@/i18n/client";
import { isItemActive, itemIndicator, type NavItem } from "@/lib/navigation";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { useWhere } from "@/lib/going";
import { cn } from "@/lib/utils";

export function SidebarNav({
  items,
  user,
  badges = {},
}: {
  items: NavItem[];
  user: { full_name: string; role: Role; otherRole: Role | null };
  badges?: NavIndicators;
}) {
  const pathname = useWhere();
  const m = useMessages().shell;

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-sidebar text-sidebar-foreground lg:flex print:hidden">
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-5 pb-4">
        <Link href="/dashboard" className="flex items-center gap-2.5 rounded-xl px-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <PcfLogo />
          <span className="flex flex-col leading-tight">
            <span className="text-[15px] font-bold">{m.appName}</span>
            <span className="text-xs text-muted-foreground">{m.tagline}</span>
          </span>
        </Link>
        <NotificationBell />
      </div>

      <nav aria-label={m.primaryNav} className="flex-1 overflow-y-auto px-3.5 py-1">
        <ul className="space-y-1">
          {items.map((item) => {
            const active = isItemActive(pathname, item);
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-full px-3.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  )}
                >
                  <item.icon className="size-4.5 shrink-0" aria-hidden />
                  {m.menu[item.id]}
                  <NavPills indicator={itemIndicator(item, badges)} />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Chewy's floor: it lives here, just above you */}
      <ChewyPet role={user.role} badges={badges} canBeBig className="mx-3 mt-2" />
      <div className="mx-3 border-t border-sidebar-border pt-2 pb-3">
        <UserMenu user={user} />
        <div className="mt-1 flex items-center justify-between px-1">
          <AccentPicker />
          <ThemeButton />
        </div>
      </div>
    </aside>
  );
}
