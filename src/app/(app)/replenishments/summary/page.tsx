import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { AccountSummaryView, ChoiceLinks } from "@/components/replenishments/account-summary-view";
import { Callout } from "@/components/shared/callout";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { EmptyState } from "@/components/shared/empty-state";
import { ReadSheetButton } from "@/components/sheets/read-sheet-button";
import { SheetProblem } from "@/components/sheets/sheet-problem";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { isGrokbotBook } from "@/lib/grokbot/targets";
import { accountSummaries, CURRENT, WHOLE_TAB } from "@/lib/sheets/account-summary";
import { sheetsAdmin } from "@/lib/sheets/database";
import { readAge } from "@/lib/sheets/read-age";
import type { SheetTab } from "@/lib/sheets/types";
import { createClient } from "@/lib/supabase/server";

const url = (fund: string, choice: string) => `/replenishments/summary?${new URLSearchParams({ fund, for: choice })}`;

// The summary of accounts of a fund's sheet for the current fund, one replenishment, or the whole tab. It reads the
// app's copy of the sheet and changes nothing.
export default async function AccountSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireUser("/replenishments");
  const params = await searchParams;

  // Only the funds this person may see; their sheets are then read with the server's own access.
  const funds = await (await createClient()).from("funds").select("id, name").order("name");
  if (funds.error) throw new Error(funds.error.message);
  const db = sheetsAdmin();
  const workbooks = funds.data.length
    ? await db.from("sheet_workbooks").select("id, fund_id, active_sheet_id, catalog, last_synced_at, sync_error, refresh_until").in("fund_id", funds.data.map((fund) => fund.id)).eq("enabled", true)
    : { data: [], error: null };
  if (workbooks.error) throw new Error("Could not read the fund sheets.");
  const options = funds.data.flatMap((fund) => {
    const book = (workbooks.data ?? []).find((row) => row.fund_id === fund.id);
    return book ? [{ fund, book }] : [];
  });
  const selected = options.find((option) => option.fund.id === params.fund) ?? options[0];

  const back = (
    <Button variant="outline" nativeButton={false} render={<Link href="/replenishments" />}>Back</Button>
  );
  if (!selected)
    return (
      <div className="space-y-6">
        <PageHeader title="Summary of accounts" actions={back} />
        <EmptyState icon={FileSpreadsheet} title="No fund sheet to show" description="The summary appears for funds that keep their ledger in a Google Sheet." />
      </div>
    );

  const { fund, book } = selected;
  const tab = (book.catalog as unknown as SheetTab[]).find((entry) => entry.sheetId === book.active_sheet_id);
  const lines = tab
    ? await db.from("sheet_expenses").select("source_row, category, amount").eq("book_id", book.id).eq("sheet_id", tab.sheetId).order("source_row").limit(1000)
    : { data: [], error: null };
  if (lines.error) throw new Error("Could not read the sheet's expenses.");

  // Before the first read that kept the markers, only the whole tab can be added up.
  const markersKnown = Boolean(tab?.markers);
  const all = accountSummaries(lines.data ?? [], tab?.markers ?? []);
  const summaries = markersKnown ? all : all.filter((entry) => entry.id === WHOLE_TAB);
  const asked = typeof params.for === "string" ? params.for : CURRENT;
  const summary = summaries.find((entry) => entry.id === asked) ?? summaries[0];
  const missing = markersKnown && summary.id !== asked && /^\d{1,6}$/.test(asked);
  const latest = summaries.find((entry) => entry.marker !== null)?.label ?? null;
  const canRead = (viewer.role === "admin" || viewer.role === "accounting") && isGrokbotBook(book.id);
  const age = readAge(book.last_synced_at);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary of accounts"
        description="What was spent per account: for the current fund, one replenishment, or the whole sheet tab."
        actions={
          <>
            {back}
            <PrintButton />
            <CsvExportButton
              key={`${fund.id}:${summary.id}`}
              filename={`summary-${book.id}-${summary.label.replace("#", "").replace(/\s+/g, "-").toLowerCase()}.csv`}
              header={["Fund", "Summary for", "Account", "Entries", "Amount"]}
              rows={summary.accounts.map((account) => [fund.name, summary.label, account.tag, account.count, account.amount.toFixed(2)])}
            />
          </>
        }
      />
      {options.length > 1 ? (
        <ChoiceLinks title="Fund" links={options.map((option) => ({ id: option.fund.id, label: option.fund.name, href: url(option.fund.id, CURRENT), active: option.fund.id === fund.id }))} />
      ) : null}
      <ChoiceLinks title="Summary for" links={summaries.map((entry) => ({ id: entry.id, label: entry.label, href: url(fund.id, entry.id), active: entry.id === summary.id }))} />
      {!markersKnown ? (
        <Callout tone="info" title="Only the whole tab for now">
          The app has not read where the green markers are in this sheet yet. The current fund and each replenishment appear after the next read of the sheet.
        </Callout>
      ) : missing ? (
        <Callout tone="warning" title={`Replenishment #${asked} is not in the sheet's current tab`}>
          Showing the current fund instead. A replenishment is listed once its green marker is in the sheet and the app has read it.
        </Callout>
      ) : null}
      <AccountSummaryView
        fundName={fund.name}
        summary={summary}
        latest={latest}
        readLabel={book.last_synced_at ? `From the sheet as read on ${formatDateTime(book.last_synced_at)}` : "The sheet has not been read yet"}
      />
      <div className="space-y-3 print:hidden">
        <SheetProblem syncError={book.sync_error} />
        {age.stale ? (
          <p className="text-sm text-amber-700 dark:text-amber-400">{age.label}. Edits made by hand in the sheet since then are not in this summary yet.</p>
        ) : null}
        {canRead ? <ReadSheetButton book={book.id} /> : null}
      </div>
    </div>
  );
}
