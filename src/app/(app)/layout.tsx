import { redirect } from "next/navigation";

import { I18nProvider } from "@/i18n/client";
import { getLang } from "@/i18n/server";
import { isChristmas } from "@/lib/season";
import { AppShell } from "@/components/layout/app-shell";
import { UpdateBanner } from "@/components/layout/update-banner";
import { currentBuildId } from "@/lib/build-id";
import { getCurrentUser } from "@/lib/auth";
import { loadNavIndicators, type NavIndicators } from "@/lib/nav-indicators";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Not awaited: the page and the menu appear at once, and the indicators fill in when their counts are ready (they used to
  // hold up every page). The menu then refreshes them as the person moves around.
  const badges = loadNavIndicators().catch((): NavIndicators => ({}));
  return (
    <>
      <I18nProvider lang={await getLang()}>
        <AppShell user={user} badges={badges} christmas={isChristmas(new Date())}>
          {children}
        </AppShell>
        <UpdateBanner loadedId={currentBuildId()} />
      </I18nProvider>
    </>
  );
}
