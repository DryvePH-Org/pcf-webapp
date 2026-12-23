import Link from "next/link";
import { Check, TriangleAlert } from "lucide-react";

import { MoneyText } from "@/components/shared/money-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPHP } from "@/lib/money";
import { CURRENT, WHOLE_TAB, markerDifference, type AccountSummary } from "@/lib/sheets/account-summary";

export type SummaryLinks = { id: string; label: string; href: string; active: boolean }[];

// A row of choices that are plain links, so a chosen summary can be bookmarked or sent to someone.
export function ChoiceLinks({ title, links }: { title: string; links: SummaryLinks }) {
  return (
    <nav aria-label={title} className="space-y-2 print:hidden">
      <p className="text-sm font-medium">{title}</p>
      <div className="flex flex-wrap gap-2">
        {links.map((link) => (
          <Button
            key={link.id}
            variant={link.active ? "default" : "outline"}
            nativeButton={false}
            render={<Link href={link.href} aria-current={link.active ? "page" : undefined} />}
          >
            {link.label}
          </Button>
        ))}
      </div>
    </nav>
  );
}

function covers(summary: AccountSummary, latest: string | null) {
  if (summary.id === WHOLE_TAB) return "Every expense in the sheet's current tab.";
  if (summary.id === CURRENT)
    return latest ? `Expenses after the green marker ${latest}: not replenished yet.` : "No replenishment in this tab yet, so this is every expense in it.";
  return `The expenses that replenishment ${summary.label} paid back.`;
}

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
          <p className="flex items-start gap-2 text-sm text-emerald-700 dark:text-emerald-300">
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Same as the green marker in the sheet: {formatPHP(summary.marker)}.</span>
          </p>
        ) : (
          <p className="flex items-start gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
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
