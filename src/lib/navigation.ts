import {
  ChartColumn,
  ClipboardCheck,
  HandCoins,
  History,
  House,
  Landmark,
  RefreshCw,
  Settings,
  Table2,
  type LucideIcon,
} from "lucide-react";

import { OLD_LISTS } from "@/lib/advances";
import { canAccessRoute, type Role } from "@/lib/permissions";

// The menu has one entry for each job, not one for each table. An entry with more than one page shows them as tabs at
// the top (components/layout/section-tabs.tsx), so every page is still one or two taps away.
export type NavPage = { href: string; label: string; /** other addresses that belong to it */ also?: string[] };
export type NavId = "home" | "advances" | "mycash" | "approvals" | "replenishments" | "reports" | "sheets" | "funds" | "history" | "settings";
export type NavItem = {
  id: NavId;
  label: string;
  // the word under the phone's bottom bar, when the full one is too long
  shortLabel?: string;
  icon: LucideIcon;
  // where the entry goes: the first page this person may open
  href: string;
  pages: NavPage[];
};

type Entry = Omit<NavItem, "href">;

// The page of one advance is under its request, its voucher or its receipts.
const ADVANCE_PAGES: NavPage[] = [{ href: "/advances", label: "Cash advances", also: OLD_LISTS }];

const ENTRIES: Record<NavId, Entry> = {
  home: { id: "home", label: "Dashboard", icon: House, pages: [{ href: "/dashboard", label: "Dashboard" }] },
  // Day-to-day work, in the order money moves: ask, spend, justify, settle.
  advances: { id: "advances", label: "Cash advances", shortLabel: "Cash", icon: HandCoins, pages: ADVANCE_PAGES },
  mycash: { id: "mycash", label: "My cash advances", shortLabel: "My cash", icon: HandCoins, pages: ADVANCE_PAGES },
  approvals: { id: "approvals", label: "Approvals", icon: ClipboardCheck, pages: [{ href: "/approvals", label: "Approvals" }] },
  replenishments: { id: "replenishments", label: "Replenishments", shortLabel: "Replenish", icon: RefreshCw, pages: [{ href: "/replenishments", label: "Replenishments" }] },
  reports: { id: "reports", label: "Accounting", icon: ChartColumn, pages: [{ href: "/accounting", label: "Accounting" }] },
  sheets: { id: "sheets", label: "Sheet queue", shortLabel: "Queue", icon: Table2, pages: [{ href: "/sheet-queue", label: "Sheet queue" }] },
  funds: {
    id: "funds",
    label: "Funds",
    icon: Landmark,
    pages: [
      { href: "/funds", label: "Fund assignments" },
      { href: "/admin/funds", label: "Fund setup" },
    ],
  },
  history: { id: "history", label: "Audit trail", icon: History, pages: [{ href: "/audit", label: "Audit trail" }] },
  settings: {
    id: "settings",
    label: "Settings",
    icon: Settings,
    pages: [
      { href: "/admin/users", label: "Users" },
      { href: "/admin/categories", label: "Categories" },
      { href: "/admin/sheets", label: "Google Sheets" },
      { href: "/admin/notifications", label: "Notifications" },
      { href: "/admin/telegram", label: "Telegram" },
      { href: "/admin/receipt-backup", label: "Receipt backup" },
      { href: "/admin/data", label: "Data deletion" },
    ],
  },
};

// What each role sees, the most used first.
const MENU: Record<Role, NavId[]> = {
  admin: ["home", "advances", "approvals", "replenishments", "reports", "sheets", "funds", "history", "settings"],
  custodian: ["home", "advances", "replenishments", "sheets"],
  approver: ["home", "approvals", "advances", "replenishments"],
  accounting: ["home", "replenishments", "reports", "advances", "funds", "history"],
  requester: ["home", "mycash"],
};

export function navFor(role: Role): NavItem[] {
  return MENU[role].flatMap((id) => {
    const entry = ENTRIES[id];
    const pages = entry.pages.filter((page) => canAccessRoute(role, page.href));
    if (pages.length === 0) return [];
    return [{ ...entry, pages, href: pages[0].href }];
  });
}

/** Every page in a role's menu. */
export const navPagesFor = (role: Role): string[] => navFor(role).flatMap((item) => item.pages.map((page) => page.href));

// The phone's bottom bar holds five: all of them when they fit, else four and "More".
const BAR = 5;
export function mobileNavFor(role: Role): { primary: NavItem[]; overflow: NavItem[] } {
  const items = navFor(role);
  const shown = items.length <= BAR ? items.length : BAR - 1;
  return { primary: items.slice(0, shown), overflow: items.slice(shown) };
}

export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export const isItemActive = (pathname: string, item: NavItem): boolean => item.pages.some((page) => [page.href, ...(page.also ?? [])].some((href) => isNavActive(pathname, href)));

/** The tabs to show on this page: only on a list page of an entry that has more than one. */
export function sectionTabsFor(role: Role, pathname: string): NavItem | null {
  return navFor(role).find((item) => item.pages.length > 1 && item.pages.some((page) => page.href === pathname)) ?? null;
}

type Indicator = { action: number; seen: number };
/** What waits under an entry: the counts of its pages together. */
export function itemIndicator(items: NavItem | NavItem[], badges: Record<string, Indicator>): Indicator | undefined {
  const pages = (Array.isArray(items) ? items : [items]).flatMap((item) => item.pages);
  const action = pages.reduce((sum, page) => sum + (badges[page.href]?.action ?? 0), 0);
  const seen = pages.reduce((sum, page) => sum + (badges[page.href]?.seen ?? 0), 0);
  return action || seen ? { action, seen } : undefined;
}
