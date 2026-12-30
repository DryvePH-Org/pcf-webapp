import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { OLD_LISTS } from "@/lib/advances";
import { loadAdvances } from "@/lib/advances-data";
import { countApprovals } from "@/lib/approvals-data";
import { getCurrentUser } from "@/lib/auth";
import { loadSheetQueue } from "@/lib/grokbot/queue-data";
import { readAge } from "@/lib/sheets/read-age";
import { isBookOpen } from "@/lib/sheets/open-books";
import { canAccessRoute, canPerform } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

// What the side menu shows beside a page. `action` is work this person still has to do: it stays until the work is
// done, whoever opens the page. `seen` is news to look at (a decision, a status change): it goes away once the person
// opens the page.
export type NavIndicator = { action: number; seen: number };
export type NavIndicators = Record<string, NavIndicator>;

// Notifications that only need to be seen. An "action" one is covered by the live counts below instead.
export const SEEN_TONES = ["info", "success", "alert"] as const;

// The menu page a notification link belongs to: "/requests/abc?x=1" is under "/advances".
export function navHrefFor(linkPath: string | null, hrefs: readonly string[]): string | null {
  if (!linkPath) return null;
  const path = linkPath.split("?")[0];
  // one advance is under its request, its voucher or its receipts; all of them are in the one list
  if (hrefs.includes("/advances") && OLD_LISTS.some((old) => path === old || path.startsWith(`${old}/`))) return "/advances";
  let best: string | null = null;
  for (const href of hrefs) {
    if ((path === href || path.startsWith(`${href}/`)) && (!best || href.length > best.length)) best = href;
  }
  return best;
}

async function count(query: PromiseLike<{ count: number | null; error: unknown }>) {
  const result = await query;
  return result.error ? 0 : (result.count ?? 0);
}

export const loadNavIndicators = cache(async (): Promise<NavIndicators> => {
  const user = await getCurrentUser();
  if (!user) return {};
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const isAdmin = user.role === "admin";
  const canApprove = canPerform(user.role, "voucher.approve");
  const canAccounting = canPerform(user.role, "replenishment.review");
  const head = { count: "exact", head: true } as const;

  const actions: Record<string, Promise<number>> = {};
  const add = (href: string, work: Promise<number>) => {
    if (canAccessRoute(user.role, href)) actions[href] = work.catch(() => 0);
  };

  // Every advance that needs this person, whatever its step: the same list the page opens with.
  add("/advances", loadAdvances().then(({ rows }) => rows.filter((row) => row.mine).length));

  if (canApprove) {
    // the decisions people wait for; released vouchers to look at are on the page, but nobody waits for them
    add("/approvals", countApprovals(user.role));
  }

  if (canAccounting || canApprove) {
    // Accounting checks the new ones and hands over the approved ones; the approver has those Accounting passed.
    const stages = [...(canAccounting ? ["submitted" as const, "approved" as const] : []), ...(canApprove ? ["accounting_approved" as const] : [])];
    add("/replenishments", count(db.from("replenishments").select("id", head).in("status", stages)));
  }

  if (user.approvesFunds.length) {
    // a custodian who is also the approver of a fund: the ones Accounting passed there
    add("/replenishments", count(db.from("replenishments").select("id", head).eq("status", "accounting_approved").in("fund_id", [...user.approvesFunds])));
  }

  // Jobs the bot could not finish, and numbers in the sheet that do not agree with the app.
  add(
    "/sheet-queue",
    loadSheetQueue(user).then((queue) => queue.rows.filter((row) => row.state === "attention").length + queue.checks.length),
  );
  if (isAdmin || user.role === "accounting") {
    const admin = createAdminClient();
    const typed = admin as unknown as SupabaseClient<WorkflowDatabase>;
    add(
      "/accounting",
      Promise.all([
        count(
          typed
            .from("sheet_edit_log")
            .select("id", head)
            .in("kind", ["number_unknown", "missing_in_sheet", "amount_differs"])
            .eq("applied", false)
            .is("resolved_at", null),
        ),
        // a sheet that has not been read for days: hand edits since then are not in the app yet
        Promise.resolve(admin.from("sheet_workbooks").select("id, last_synced_at").eq("enabled", true)).then(
          (books) => (books.data ?? []).filter((book) => isBookOpen(book.id) && readAge(book.last_synced_at).stale).length,
        ),
      ]).then(([flags, stale]) => flags + stale),
    );
  }

  // News: unread notifications that only need to be seen, by the menu page they point to.
  const news = db
    .from("notifications")
    .select("link_path")
    .is("read_at", null)
    .in("tone", [...SEEN_TONES])
    .not("link_path", "is", null)
    .limit(300);

  const [entries, unread] = await Promise.all([Promise.all(Object.entries(actions).map(async ([href, work]) => [href, await work] as const)), news]);
  const result: NavIndicators = {};
  for (const [href, action] of entries) if (action > 0) result[href] = { action, seen: 0 };
  const allHrefs = NAV_NEWS_PAGES.filter((href) => canAccessRoute(user.role, href));
  for (const row of unread.data ?? []) {
    const href = navHrefFor(row.link_path, allHrefs);
    if (!href) continue;
    (result[href] ??= { action: 0, seen: 0 }).seen++;
  }
  return result;
});

// Pages that can carry news even when they have no work counter of their own.
const NAV_NEWS_PAGES = ["/dashboard", "/advances", "/approvals", "/replenishments", "/sheet-queue", "/accounting", "/funds", "/audit"];
