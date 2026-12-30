import Link from "@/components/shared/link";
import { LoadingArea } from "@/components/shared/loading-area";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { AccountSummaryCard, AccountSummaryView, ChoiceLinks } from "@/components/replenishments/account-summary-view";
import { Callout } from "@/components/shared/callout";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { EmptyState } from "@/components/shared/empty-state";
import { topButtons } from "@/components/shared/glance";
import { ReadSheetButton } from "@/components/sheets/read-sheet-button";
import { SheetProblem } from "@/components/sheets/sheet-problem";
import { getMessages } from "@/i18n/server";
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
  const messages = (await getMessages()).replenishments;
  const w = messages.sum;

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
    <Link href="/replenishments" className="tap-link inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline print:hidden">
      <ArrowLeft className="size-4" aria-hidden />
      {messages.back}
    </Link>
  );
  if (!selected)
    return (
      <div className="space-y-5">
        {back}
        <PageHeader title={messages.summary} />
        <EmptyState icon={FileSpreadsheet} title={w.none} description={w.noneSay} />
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

  const nameOf = (label: string) => w.labels[label] ?? label;

  return (
    <>
      {/* on paper: the form as it always was */}
      <div className="hidden space-y-6 print:block">
        <PageHeader title="Summary of accounts" description="What was spent per account: for the current fund, one replenishment, or the whole sheet tab." />
        <AccountSummaryView
          fundName={fund.name}
          summary={summary}
          latest={latest}
          readLabel={book.last_synced_at ? `From the sheet as read on ${formatDateTime(book.last_synced_at)}` : "The sheet has not been read yet"}
        />
      </div>

      <div className="space-y-4 print:hidden">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            {back}
            <div className={topButtons}>
              <PrintButton />
              <CsvExportButton
                key={`${fund.id}:${summary.id}`}
                label={messages.exportCsv}
                filename={`summary-${book.id}-${summary.label.replace("#", "").replace(/\s+/g, "-").toLowerCase()}.csv`}
                header={["Fund", "Summary for", "Account", "Entries", "Amount"]}
                rows={summary.accounts.map((account) => [fund.name, summary.label, account.tag, account.count, account.amount.toFixed(2)])}
              />
            </div>
          </div>
          <PageHeader title={messages.summary} description={w.description} />
        </div>
        {options.length > 1 ? (
          <ChoiceLinks title={w.fund} links={options.map((option) => ({ id: option.fund.id, label: option.fund.name, href: url(option.fund.id, CURRENT), active: option.fund.id === fund.id }))} />
        ) : null}
        <ChoiceLinks title={w.choose} links={summaries.map((entry) => ({ id: entry.id, label: nameOf(entry.label), href: url(fund.id, entry.id), active: entry.id === summary.id }))} />
        {!markersKnown ? (
          <Callout tone="info" title={w.onlyWhole}>{w.onlyWholeBody}</Callout>
        ) : missing ? (
          <Callout tone="warning" title={w.missing(asked)}>{w.missingBody}</Callout>
        ) : null}
        <LoadingArea>
          <AccountSummaryCard title={`${fund.name} · ${nameOf(summary.label)}`} summary={summary} latest={latest} read={book.last_synced_at ? w.readOn(formatDateTime(book.last_synced_at)) : w.notRead} w={messages} />
        </LoadingArea>
        <SheetProblem syncError={book.sync_error} />
        {age.stale ? <p className="text-sm text-wait">{age.label}. {w.stale}</p> : null}
        {canRead ? <ReadSheetButton book={book.id} /> : null}
      </div>
    </>
  );
}
