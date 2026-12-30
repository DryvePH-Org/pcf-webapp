import Link from "@/components/shared/link";
import { ChartBar, Check, TriangleAlert } from "lucide-react";

import { AmountBars, GlanceCard, Nothing } from "@/components/shared/glance";
import { MoneyText } from "@/components/shared/money-text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Messages } from "@/i18n";
import { formatPHP, formatPHPBig } from "@/lib/money";
import { CURRENT, WHOLE_TAB, markerDifference, type AccountSummary } from "@/lib/sheets/account-summary";
import { cn } from "@/lib/utils";

export type SummaryLinks = { id: string; label: string; href: string; active: boolean }[];

// A row of choices that are plain links, so a chosen summary can be bookmarked or sent to someone.
export function ChoiceLinks({ title, links }: { title: string; links: SummaryLinks }) {
  return (
    <nav aria-label={title} className="print:hidden">
      <p className="mb-1.5 text-[13px] text-muted-foreground">{title}</p>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.id}>
            <Link
              href={link.href}
              scroll={false}
              aria-current={link.active ? "page" : undefined}
              className={cn("inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11", link.active ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent")}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The summary on the screen: each account with a bar. The printed one is AccountSummaryView. */
export function AccountSummaryCard({ title, summary, latest, read, w }: { title: string; summary: AccountSummary; latest: string | null; /** when the sheet was read */ read: string; w: Messages["replenishments"] }) {
  const difference = markerDifference(summary);
  const covered = summary.id === WHOLE_TAB ? w.sum.whole : summary.id === CURRENT ? w.sum.current(latest) : w.sum.paidBack(summary.label);
  return (
    <GlanceCard icon={ChartBar} title={title} hint={`${covered} ${read}`} width="all" value={formatPHPBig(summary.total)}>
      {summary.marker === null ? null : (
        <p className={cn("flex items-start gap-2 rounded-2xl px-3.5 py-3 text-[15px] leading-snug font-medium", difference === 0 ? "bg-good-soft text-good" : "bg-wait-soft text-wait")}>
          {difference === 0 ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}
          {difference === 0 ? w.sum.same(formatPHP(summary.marker)) : w.sum.differs(formatPHP(summary.marker), formatPHP(Math.abs(difference)), difference > 0)}
        </p>
      )}
      {summary.count ? (
        <AmountBars rows={summary.accounts.map((account) => ({ key: account.tag, label: account.tag, note: w.sum.entries(account.count), amount: account.amount }))} total={{ label: `${w.table.total} · ${w.sum.entries(summary.count)}`, amount: summary.total }} />
      ) : <Nothing>{w.sum.empty}</Nothing>}
      <p className="text-[13px] text-muted-foreground">{w.sum.unlisted}</p>
    </GlanceCard>
  );
}

function covers(summary: AccountSummary, latest: string | null) {
  if (summary.id === WHOLE_TAB) return "Every expense in the sheet's current tab.";
  if (summary.id === CURRENT)
    return latest ? `Expenses after the green marker ${latest}: not replenished yet.` : "No replenishment in this tab yet, so this is every expense in it.";
  return `The expenses that replenishment ${summary.label} paid back.`;
}

/** The printed summary. It stays as it is. */
export function AccountSummaryView({ fundName, summary, latest, readLabel }: {
  fundName: string;
  summary: AccountSummary;
  // the newest replenishment in the tab, for example "#15"
  latest: string | null;
  readLabel: string;
}) {
  const difference = markerDifference(summary);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{fundName} · {summary.label}</CardTitle>
        <CardDescription>{covers(summary, latest)} {readLabel}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {summary.marker === null ? null : difference === 0 ? (
          <p className="flex items-start gap-2 text-sm text-emerald-700 dark:text-good">
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Same as the green marker in the sheet: {formatPHP(summary.marker)}.</span>
          </p>
        ) : (
          <p className="flex items-start gap-2 text-sm font-medium text-amber-700 dark:text-wait">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              The green marker in the sheet is {formatPHP(summary.marker)}, so these expenses are {formatPHP(Math.abs(difference))} {difference > 0 ? "more" : "less"}. Check the lines above that marker.
            </span>
          </p>
        )}
        {summary.count === 0 ? (
          <p className="text-sm text-muted-foreground">No expenses here yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Entries</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {summary.accounts.map((account) => (
                <TableRow key={account.tag}>
                  <TableCell className="whitespace-normal">{account.tag}</TableCell>
                  <TableCell className="text-right tabular-nums">{account.count}</TableCell>
                  <TableCell className="text-right"><MoneyText value={account.amount} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{summary.count}</TableCell>
                <TableCell className="text-right"><MoneyText value={summary.total} /></TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
        <p className="text-xs text-muted-foreground">Accounts with nothing spent are not listed.</p>
      </CardContent>
    </Card>
  );
}
