"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PcfLogo } from "@/components/layout/pcf-logo";
import { ChewyPet } from "@/components/chewy/chewy-pet";

import { NavPills } from "@/components/layout/nav-pills";
import { NotificationBell } from "@/components/layout/notification-bell";
import { UserMenu } from "@/components/layout/user-menu";
import { useMessages } from "@/i18n/client";
import {
  isNavActive,
  type NavGroup,
} from "@/lib/navigation";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export function SidebarNav({
  groups,
  user,
  badges = {},
}: {
  groups: NavGroup[];
  user: { full_name: string; role: Role; otherRole: Role | null };
  badges?: NavIndicators;
}) {
  const pathname = usePathname();
  const m = useMessages().shell;

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex print:hidden">
      <Link
        href="/dashboard"
        className="flex h-16 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-5"
      >
        <PcfLogo />
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold">{m.appName}</span>
          <span className="text-xs text-muted-foreground">{m.tagline}</span>
        </span>
      </Link>
      <div className="flex shrink-0 items-center justify-between border-b border-sidebar-border px-3 py-1.5">
        <span className="px-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{m.notifications}</span>
        <NotificationBell />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            <p className="px-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              {m.groups[group.label] ?? group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isNavActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm font-medium transition-colors",
                        active
                          ? "bg-primary/10 font-semibold text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-primary"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground",
                      )}
                    >
                      <item.icon className="size-4" />
                      {m.nav[item.href] ?? item.label}
                      <NavPills indicator={badges[item.href]} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Chewy's floor: it lives here, just above you */}
      <ChewyPet role={user.role} badges={badges} canBeBig className="mx-3 mt-2" />
      <div className="border-t border-sidebar-border p-3">
        <UserMenu user={user} />
      </div>
    </aside>
  );
}
