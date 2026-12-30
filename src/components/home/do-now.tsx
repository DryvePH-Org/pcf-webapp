import { ClipboardCheck } from "lucide-react";

import { GlanceCard, LinkRows, Nothing, type GlanceWidth } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import type { HomeWork } from "@/lib/home-work";
import { formatPHPBig } from "@/lib/money";
import { canAccessRoute, type Role } from "@/lib/permissions";

type Row = { key: string; count: number | null; href: string; note?: string; late?: boolean; /** shown only when something waits */ rare?: boolean; /** looking at it can wait: not counted as work */ quiet?: boolean };

export function workRows(work: HomeWork, h: Messages["home"], role: Role): Row[] {
  // a custodian who is also a fund's approver decides on the pages they already use
  const approvals = (own: string) => (canAccessRoute(role, "/approvals") ? "/approvals" : own);
  const settle = work.settlements;
  const cash = !settle?.count
    ? undefined
    : settle.takeBack && settle.payOut
      ? h.takeAndPay(formatPHPBig(settle.takeBack), formatPHPBig(settle.payOut))
      : settle.takeBack
        ? h.takeBack(formatPHPBig(settle.takeBack))
        : h.payOut(formatPHPBig(settle.payOut));
  const rows: Row[] = [
    { key: "replenishmentsToCheck", count: work.replenishmentsToCheck, href: "/replenishments" },
    { key: "cashToHandOver", count: work.cashToHandOver, href: "/replenishments" },
    { key: "largeRequests", count: work.largeRequests, href: approvals("/advances?stage=asked") },
    { key: "vouchersToApprove", count: work.vouchersToApprove, href: approvals("/advances?stage=ready"), rare: true },
    { key: "extraToApprove", count: work.extraToApprove, href: approvals("/advances?stage=settle"), rare: true },
    { key: "replenishmentsToApprove", count: work.replenishmentsToApprove, href: approvals("/replenishments?stage=accounting_approved") },
    { key: "requests", count: work.requests, href: "/advances?stage=asked" },
    { key: "toRelease", count: work.toRelease, href: "/advances?stage=ready" },
    { key: "receipts", count: work.receipts, href: "/advances?stage=check" },
    { key: "settlements", count: settle?.count ?? null, href: "/advances?stage=settle", note: cash },
    { key: "flagged", count: work.flagged, href: "/advances?show=flagged", late: true, rare: true },
    { key: "releasesToSee", count: work.releasesToSee, href: "/approvals", quiet: true },
  ];
  return rows.filter((row) => row.count !== null && !(row.rare && row.count === 0));
}

export const workTotal = (rows: Row[]) => rows.reduce((total, row) => total + (row.quiet ? 0 : (row.count ?? 0)), 0);

export function DoNow({ work, h, role, width = "seven" }: { work: HomeWork; h: Messages["home"]; role: Role; width?: GlanceWidth }) {
  const rows = workRows(work, h, role);
  return (
    <GlanceCard icon={ClipboardCheck} title={h.doNow} hint={h.doNowHint} width={width} value={work.failed ? undefined : String(workTotal(rows))} unit={h.toDo}>
      {work.failed ? <p role="alert" className="rounded-2xl bg-late-soft px-4 py-3 text-sm font-medium text-late">{h.countError}</p> : null}
      {rows.length ? <LinkRows rows={rows.map((row) => ({ key: row.key, label: h.rows[row.key][0], note: row.note ?? h.rows[row.key][1], count: row.count ?? 0, href: row.href, late: row.late, quiet: row.quiet }))} /> : work.failed ? null : <Nothing>{h.nothingForYou}</Nothing>}
    </GlanceCard>
  );
}
