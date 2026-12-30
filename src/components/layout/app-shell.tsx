"use client";

import Link from "@/components/shared/link";
import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PcfLogo } from "@/components/layout/pcf-logo";
import { ChewyPet } from "@/components/chewy/chewy-pet";
import { PetProvider } from "@/components/chewy/pet-context";

import { LanguagePrompt } from "@/components/layout/language-prompt";
import { NotificationBell } from "@/components/layout/notification-bell";
import { BottomTabBar } from "@/components/layout/bottom-tab-bar";
import { SectionTabs } from "@/components/layout/section-tabs";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { UserMenu } from "@/components/layout/user-menu";
import { LoadingArea } from "@/components/shared/loading-area";
import { useMessages } from "@/i18n/client";
import { GoContext, useGo } from "@/lib/going";
import { markNavSeen } from "@/actions/nav-indicators";
import { mobileNavFor, navFor } from "@/lib/navigation";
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
  const go = useGo();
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
      const answer = await fetch("/api/nav-indicators", { cache: "no-store" });
      if (answer.ok) setBadges((await answer.json()) as NavIndicators);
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
  const items = navFor(user.role);
  const { primary, overflow } = mobileNavFor(user.role);

  return (
    <GoContext value={go}>
    <PetProvider initial={user.pet} christmas={christmas}>
    <div className="min-h-svh bg-background print:min-h-0 print:bg-white">
      <SidebarNav items={items} user={user} badges={badges} />

      <div className="flex min-h-svh flex-col lg:pl-64 print:block print:min-h-0 print:pl-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 bg-background/95 px-4 backdrop-blur lg:hidden print:hidden">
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

        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-7 lg:pb-12 print:max-w-none print:p-0">
          <SectionTabs role={user.role} badges={badges} />
          <LoadingArea kind="page">{children}</LoadingArea>
        </main>
      </div>

      {user.language ? null : <LanguagePrompt />}
      <BottomTabBar primary={primary} overflow={overflow} badges={badges} />
    </div>
    </PetProvider>
    </GoContext>
  );
}
