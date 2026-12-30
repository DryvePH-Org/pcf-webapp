import type { SupabaseClient } from "@supabase/supabase-js";
import { CalendarDays, Files, FileSpreadsheet, Flag, ListChecks, ReceiptText, Settings2, Tags, Wallet } from "lucide-react";
import Link from "@/components/shared/link";

import { AccountingPrint } from "@/components/accounting/accounting-print";
import { ExpenseLines } from "@/components/accounting/expense-lines";
import { AccountingExportButton } from "@/components/accounting/export-button";
import { AccountingFilterForm } from "@/components/accounting/filters";
import { SheetEditsPanel } from "@/components/accounting/sheet-edits-panel";
import { WorkbookBalances } from "@/components/accounting/workbook-balances";
import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { Callout } from "@/components/shared/callout";
import { AmountBars, GlanceCard, GlanceGrid, HeroCard, HowItWorks, LinkRows, mainButton, MonthBars, Nothing, onHero, onHeroQuiet, sideButton, topButtons } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { RolloverRetry } from "@/components/sheets/rollover-retry";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { accountingUrl, type AccountingFilters } from "@/lib/accounting";
import { loadAccountingFilters, loadAccountingReport } from "@/lib/accounting-data";
import { requireUser } from "@/lib/auth";
import { daysAgoIso, formatDate, formatMonth } from "@/lib/dates";
import { formatPHP, formatPHPBig } from "@/lib/money";
import { sheetProblem } from "@/lib/sheets/book-status";
import { isBookOpen } from "@/lib/sheets/open-books";
import { readAge } from "@/lib/sheets/read-age";
import type { SheetTab, Workbook } from "@/lib/sheets/types";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { WorkflowDatabase } from "@/lib/workflow";

export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const viewer = await requireUser("/accounting");
  const params = await searchParams;
  const [db, messages] = await Promise.all([createClient(), getMessages()]);
  const w = messages.accounting;
  // hand edits in the sheet that the app followed or could not follow: the last 30 days, and anything still open
  const sinceEdits = daysAgoIso(30);
  const [normalized, workbooks, profiles, funds, sheetEdits] = await Promise.all([
    loadAccountingFilters(params),
    db.from("sheet_workbooks").select("*").order("name"),
    db.from("profiles").select("id,full_name,role,also_custodian").order("full_name"),
    // a fund with no workbook is listed as "fund:<id>"
    (db as unknown as SupabaseClient<WorkflowDatabase>).from("funds").select("id,name,sheet_ledger").order("name"),
    (db as unknown as SupabaseClient<WorkflowDatabase>)
      .from("sheet_edit_log")
      .select("id,kind,summary,applied,detected_at,resolved_at")
      .or(`and(applied.eq.false,resolved_at.is.null),and(applied.eq.true,detected_at.gte.${sinceEdits})`)
      .order("detected_at", { ascending: false })
      .limit(30),
  ]);
  if (workbooks.error || profiles.error || funds.error)
    throw new Error("Could not load the Accounting dashboard.");
  const { filters, error } = normalized;
  const books = workbooks.data as Workbook[];
  const people = new Map(
    profiles.data.map((person) => [person.id, person.full_name]),
  );
  const scopedBooks = books.filter(
    (book) =>
      (!filters.book || book.id === filters.book) &&
      (!filters.custodian ||
        (filters.custodian === "unassigned"
          ? book.custodian_id === null
          : book.custodian_id === filters.custodian)),
  );
  if (error)
    return (
      <div className="space-y-5">
        <PageHeader title={w.title} description={w.description} />
        <Callout tone="danger" title={w.find.wrong}>{error}</Callout>
        <Button variant="outline" className="h-11" nativeButton={false} render={<Link href="/accounting" />}>{w.find.reset}</Button>
      </div>
    );
  let pendingQuery = db
    .from("sheet_rollovers")
    .select("id,replenishment_id,target_name,error,book_id", { count: "exact" })
    .eq("status", "pending")
    .order("created_at")
    .limit(5);
  pendingQuery = pendingQuery.in(
    "book_id",
    scopedBooks.map((book) => book.id),
  );
  const [report, pending] = await Promise.all([loadAccountingReport(filters), pendingQuery]);
  if (pending.error)
    throw new Error("Could not read the replenishment markers.");
  // every place records can belong to: the sheet workbooks, the funds with no sheet, and any other fund with records here
  const bookOptions = [
    ...books.map((book) => ({ id: book.id, name: book.name, catalog: book.catalog as unknown as SheetTab[] })),
    ...(funds.data ?? [])
      .filter((fund) => !fund.sheet_ledger || filters.book === `fund:${fund.id}` || report.by_workbook.some((item) => item.book_id === `fund:${fund.id}`))
      .map((fund) => ({ id: `fund:${fund.id}`, name: fund.name, catalog: [] as SheetTab[] })),
  ];
  const period = (missing: string, all: string, from: string, to: string) =>
    filters.date_status === "missing" ? missing : filters.period === "all" ? all : `${filters.from ? formatDate(filters.from) : from} – ${filters.to ? formatDate(filters.to) : to}`;
  const periodLabel = period(w.find.missingDates, w.find.periods.all, w.find.beginning, w.find.latest);
  const selectedBook = bookOptions.find((book) => book.id === filters.book);
  const { totals } = report;
  const lastPage = Math.max(1, Math.ceil(totals.expense_count / 50));
  const url = (changes: Partial<AccountingFilters>) => accountingUrl(filters, { page: 1, ...changes });

  // the filters in use, each with a way to take it off
  const f = w.find;
  const without = (key: keyof AccountingFilters, label: string) => ({ key, label, href: url({ [key]: typeof filters[key] === "boolean" ? false : "" }) });
  const active = [
    ...(filters.q ? [without("q", `“${filters.q}”`)] : []),
    ...(filters.custodian ? [without("custodian", filters.custodian === "unassigned" ? f.unassigned : `${f.custodian}: ${people.get(filters.custodian) ?? ""}`)] : []),
    ...(filters.tab ? [without("tab", `${f.tab}: ${selectedBook?.catalog.find((tab) => String(tab.sheetId) === filters.tab)?.title ?? filters.tab}`)] : []),
    ...(filters.category ? [without("category", filters.category)] : []),
    ...(filters.classification ? [without("classification", filters.classification === "other" ? f.otherClass : filters.classification)] : []),
    ...(["company", "person", "supplier", "plate", "tin"] as const).flatMap((key) => (filters[key] ? [without(key, `${f[key]}: ${filters[key]}`)] : [])),
    ...(filters.receipt ? [without("receipt", `${f.receipt}: ${f.receipts[filters.receipt]}`)] : []),
    ...(filters.date_status ? [without("date_status", f.missingDates)] : []),
    ...(filters.repeats ? [without("repeats", f.repeats)] : []),
  ];

  const edits = sheetEdits.data ?? [];
  const stale = scopedBooks.filter((book) => isBookOpen(book.id) && book.enabled && !book.refresh_until && (readAge(book.last_synced_at).stale || sheetProblem(book.sync_error)?.kind === "failed")).length;
  const checks = ([
    { key: "markers", count: pending.count ?? 0, href: "#markers", late: true },
    { key: "edits", count: edits.filter((edit) => !edit.applied && !edit.resolved_at).length, href: "#sheet-edits" },
    { key: "sheets", count: stale, href: "#workbooks" },
    { key: "tags", count: totals.missing_tags, href: url({ classification: "other" }) },
    { key: "dates", count: report.undated_scope, href: url({ period: "all", date_status: "missing" }) },
    { key: "receipts", count: totals.missing_receipt_numbers, href: url({ receipt: "missing" }), quiet: true },
  ] as const)
    .filter((row) => row.count > 0)
    .map((row) => ({ ...row, label: w.checks[row.key][0], note: w.checks[row.key][1] }));

  const amount = Number(totals.amount), ce = Number(totals.ce_amount), nce = Number(totals.nce_amount);
  const others = Math.round((amount - ce - nce) * 100) / 100;
  const many = report.by_month.length > 6;
  const compact = new Intl.NumberFormat("en-PH", { ...(many ? {} : { style: "currency", currency: "PHP" }), notation: "compact", maximumFractionDigits: 1 });

  const charts = (
    <GlanceGrid early>
      <GlanceCard icon={Wallet} title={w.byWorkbook} hint={w.byWorkbookHint} width="split">
        {report.by_workbook.length ? (
          <AmountBars rows={report.by_workbook.map((item) => ({ key: item.book_id, label: bookOptions.find((book) => book.id === item.book_id)?.name ?? item.book_id, note: w.entries(item.count), amount: Number(item.amount), href: url({ book: item.book_id, tab: "" }) }))} />
        ) : <Nothing>{w.noSpending}</Nothing>}
      </GlanceCard>
      <GlanceCard icon={CalendarDays} title={w.byMonth} hint={w.byMonthHint} width="split">
        {report.by_month.length ? (
          <>
            <MonthBars
              bars={report.by_month.map((item) => ({
                label: formatMonth(item.month).slice(0, 3),
                value: Number(item.amount),
                text: compact.format(Number(item.amount)),
                href: url({ period: "month", month: item.month, date_status: "" }),
                title: `${formatMonth(item.month)}: ${formatPHP(item.amount)}, ${w.entries(item.count)}`,
              }))}
            />
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">{w.byMonthExact}</summary>
              <ul className="mt-2 grid gap-1">
                {report.by_month.map((item) => (
                  <li key={item.month} className="flex flex-wrap justify-between gap-2">
                    <Link className="tap-link font-medium underline-offset-4 hover:underline" href={url({ period: "month", month: item.month, date_status: "" })}>{formatMonth(item.month)}</Link>
                    <span className="tabular-nums">{formatPHP(item.amount)}</span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        ) : <Nothing>{w.noDated}</Nothing>}
      </GlanceCard>
      {report.by_category.length ? (
        <GlanceCard icon={Tags} title={w.byTag} hint={w.byTagHint} width="all">
          <div className="@container"><div className="@3xl:[&_ul]:grid-cols-2 @3xl:[&_ul]:gap-x-8">
            <AmountBars rows={report.by_category.map((item) => ({ key: item.label, label: item.label === "Unclassified" ? w.unclassified : item.label, note: w.entries(item.count), amount: Number(item.amount), second: item.label.startsWith("NCE"), href: item.label === "Unclassified" ? undefined : url({ category: item.label }) }))} />
          </div></div>
        </GlanceCard>
      ) : null}
    </GlanceGrid>
  );
  const records = (
    <section id="expenses" className="scroll-mt-20">
      <GlanceCard icon={ReceiptText} title={w.records} hint={w.recordsHint(totals.expense_count, filters.page, lastPage)} width="all">
        {report.hidden_copies ? (
          <p className="text-sm text-muted-foreground">{w.copiesHidden(report.hidden_copies)} <Link className="tap-link font-semibold text-brand-text underline-offset-4 hover:underline" href={url({ repeats: true })}>{w.copiesShow}</Link></p>
        ) : null}
        {report.rows.length ? <ExpenseLines rows={report.rows} w={w} /> : <Nothing icon={Files}>{w.noRecords}</Nothing>}
        {lastPage > 1 ? (
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            {filters.page > 1 ? <Button variant="outline" nativeButton={false} render={<Link href={`${url({ page: filters.page - 1 })}#expenses`} />}>{w.newer}</Button> : <span />}
            <span className="tabular-nums">{messages.replenishments.pageOf(filters.page, lastPage)}</span>
            {filters.page < lastPage ? <Button variant="outline" nativeButton={false} render={<Link href={`${url({ page: filters.page + 1 })}#expenses`} />}>{w.older}</Button> : <span />}
          </div>
        ) : null}
      </GlanceCard>
    </section>
  );

  return (
    <>
      <div className="space-y-5 print:hidden">
        <PageHeader
          title={w.title}
          description={w.description}
          actions={
            <div className={topButtons}>
              <Button variant="outline" nativeButton={false} render={<Link href="/accounting/workbooks" />}><Settings2 />{w.assignments}</Button>
              <PrintButton />
            </div>
          }
        />
        <div className="space-y-3">
          <AccountingFilterForm
            key={JSON.stringify(filters)}
            filters={filters}
            books={bookOptions}
            custodians={profiles.data
              .filter((person) => person.role === "custodian" || person.also_custodian || books.some((book) => book.custodian_id === person.id))
              .map((person) => ({ id: person.id, name: person.full_name }))}
            categories={report.categories}
            companies={report.companies}
            periodLabel={periodLabel}
            active={active}
          />
          <p className="text-sm text-muted-foreground">
            {filters.source === "sheet" ? <><b className="font-semibold text-wait">{w.sheetCopy}.</b> {w.sheetCopySay}</> : `${w.appRecords}.`}{" "}
            <Link className="tap-link font-semibold text-brand-text underline-offset-4 hover:underline" href={filters.source === "sheet" ? url({ source: "database", tab: "" }) : url({ source: "sheet" })}>
              {filters.source === "sheet" ? w.sheetCopyLink : w.appRecordsLink}
            </Link>
          </p>
        </div>

        <LoadingArea className="space-y-5">
        <GlanceGrid early>
          <HeroCard
            width="main"
            ring={{ percent: amount > 0 ? (ce / amount) * 100 : 0, big: amount > 0 ? `${Math.round((ce / amount) * 100)}%` : "0", small: "CE" }}
            title={totals.expense_count ? w.spent(formatPHPBig(amount)) : w.noneSpent}
            say={
              totals.expense_count ? (
                <>
                  <span className="block">{selectedBook?.name ?? f.allWorkbooks} · {periodLabel}</span>
                  <span className="block">{w.counts(totals.expense_count, totals.vouchers, totals.suppliers)}</span>
                </>
              ) : w.noneSpentSay
            }
            chips={totals.expense_count ? [`CE ${formatPHPBig(ce)}`, `NCE ${formatPHPBig(nce)}`, ...(others > 0 ? [`${w.other} ${formatPHPBig(others)}`] : [])] : []}
          >
            <AccountingExportButton className={cn("max-sm:w-full", mainButton, onHero)} disabled={!totals.expense_count} url={accountingUrl(filters, {}, "/api/accounting/export")} />
            <Button variant="outline" className={cn(sideButton, "h-13", onHeroQuiet)} nativeButton={false} render={<Link href="/accounting/export" />}><FileSpreadsheet />{w.excel}</Button>
          </HeroCard>
          <GlanceCard icon={ListChecks} title={w.check} hint={checks.length ? w.checkHint : w.checkNoneSay} width="side">
            {checks.length ? <LinkRows rows={checks} /> : <Nothing>{w.checkNone}</Nothing>}
          </GlanceCard>
        </GlanceGrid>

        {/* someone looking for an expense sees what was found first */}
        {active.length ? <>{records}{charts}</> : <>{charts}{records}</>}
        </LoadingArea>

        <section id="workbooks" className="scroll-mt-20">
          <WorkbookBalances books={scopedBooks} people={people} report={report} w={w} canRead={viewer.role === "admin" || viewer.role === "accounting"} />
        </section>

        <SheetEditsPanel edits={edits} w={w} />

        {pending.data.length ? (
          <section id="markers" className="scroll-mt-20">
            <GlanceCard icon={Flag} title={w.markers} hint={w.markersHint(pending.count ?? pending.data.length)} width="all">
              <ul className="grid gap-2">
                {pending.data.map((item) => (
                  <li key={item.id} className="space-y-2 rounded-2xl bg-background p-3.5">
                    <Link className="tap-link font-semibold text-brand-text underline-offset-4 hover:underline" href={`/replenishments/${item.replenishment_id}`}>{item.target_name ?? w.markerOpen}</Link>
                    <p className="text-sm text-muted-foreground">{item.error ?? w.markerWait}</p>
                    <RolloverRetry id={item.replenishment_id} />
                  </li>
                ))}
              </ul>
            </GlanceCard>
          </section>
        ) : null}

        <HowItWorks title={w.how}>
          <ul className="space-y-2.5">{w.howSteps.map(([name, text]) => <li key={name}><b className="font-semibold">{name}</b> {text}</li>)}</ul>
        </HowItWorks>
      </div>

      <div className="hidden print:block">
        <AccountingPrint
          report={report}
          filters={filters}
          books={bookOptions}
          workbooks={scopedBooks}
          people={people}
          periodLabel={period("Entries without valid dates", "All history", "Beginning", "Latest")}
          pending={{ count: pending.count, rows: pending.data }}
        />
      </div>
    </>
  );
}
