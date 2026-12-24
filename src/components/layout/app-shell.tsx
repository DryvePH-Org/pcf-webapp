"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PcfLogo } from "@/components/layout/pcf-logo";
import { ChewyPet } from "@/components/chewy/chewy-pet";
import { PetProvider } from "@/components/chewy/pet-context";

import { LanguagePrompt } from "@/components/layout/language-prompt";
import { NotificationBell } from "@/components/layout/notification-bell";
import { BottomTabBar } from "@/components/layout/bottom-tab-bar";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { useMessages } from "@/i18n/client";
import { markNavSeen, refreshNavIndicators } from "@/actions/nav-indicators";
import { mobileNavFor, navGroupsFor } from "@/lib/navigation";
import type { NavIndicators } from "@/lib/nav-indicators";
import type { Role } from "@/lib/permissions";
import type { PetSettings } from "@/lib/pet";
import type { Lang } from "@/i18n";

export function AppShell({
  user,
  badges: pendingBadges,
  christmas,
  children,
}: {
  user: { full_name: string; role: Role; otherRole: Role | null; pet: PetSettings; language: Lang | null };
  // arrives after the page has started to show; empty until then
  badges?: Promise<NavIndicators>;
  // the pets' Christmas party, by the server's clock
  christmas: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const m = useMessages().shell;
  const [badges, setBadges] = useState<NavIndicators>({});
  useEffect(() => {
    let live = true;
    pendingBadges?.then((value) => {
      if (live) setBadges(value);
    });
    return () => {
      live = false;
    };
  }, [pendingBadges]);

  const refresh = useCallback(async () => {
    try {
      setBadges(await refreshNavIndicators());
    } catch {
      // A dropped connection keeps what is shown.
    }
  }, []);

  // Opening a page marks the news about it as seen, then the menu counts again. Work still to be done stays.
  useEffect(() => {
    let live = true;
    markNavSeen(pathname)
      .catch(() => undefined)
      .then(() => (live ? refresh() : undefined));
    return () => {
      live = false;
    };
  }, [pathname, refresh]);

  useEffect(() => {
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);
  const groups = navGroupsFor(user.role);
  const { primary, overflow } = mobileNavFor(user.role);

  return (
    <PetProvider initial={user.pet} christmas={christmas}>
    <div className="min-h-svh bg-background print:min-h-0 print:bg-white">
      <SidebarNav groups={groups} user={user} badges={badges} />

      <div className="flex min-h-svh flex-col lg:pl-64 print:block print:min-h-0 print:pl-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden print:hidden">
          <Link
            href="/dashboard"
            className="flex min-h-11 items-center gap-2 font-semibold"
          >
            <PcfLogo className="size-9" />
            {/* on the narrowest phones the name gives Chewy room to walk */}
            <span className="hidden min-[380px]:inline">{m.appName}</span>
          </Link>
          {/* Chewy strolls in the free space of the top bar */}
          <ChewyPet role={user.role} badges={badges} bubble="below" className="flex-1 self-end" />
          <div className="flex items-center gap-1">
            <NotificationBell />
            <UserMenu user={user} compact />
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-10 lg:pb-10 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      {user.language ? null : <LanguagePrompt />}
      <BottomTabBar primary={primary} overflow={overflow} badges={badges} />
    </div>
    </PetProvider>
  );
}
