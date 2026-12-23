import { PhoneCollapse } from "@/components/shared/phone-collapse";
import { SheetEditsPanel } from "@/components/accounting/sheet-edits-panel";
import { SpendingCharts } from "@/components/accounting/spending-charts";
import Link from "next/link";
import { Files, FileSpreadsheet, Settings2, ArrowDown } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  loadAccountingFilters,
  loadAccountingReport,
} from "@/lib/accounting-data";
import { accountingUrl } from "@/lib/accounting";
import type { Workbook, SheetTab } from "@/lib/sheets/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { daysAgoIso, formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { AccountingFilterForm } from "@/components/accounting/filters";
import { AccountingExportButton } from "@/components/accounting/export-button";
import { WorkbookOverview } from "@/components/accounting/workbook-overview";
import { RolloverRetry } from "@/components/sheets/rollover-retry";
import { MoneyText } from "@/components/shared/money-text";
import { ResponsiveList } from "@/components/shared/responsive-list";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";

export default async function AccountingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const viewer = await requireUser("/accounting");
  const params = await searchParams;
  const db = await createClient();
  const [normalized, workbooks, profiles, databaseFunds] = await Promise.all([
    loadAccountingFilters(params),
    db.from("sheet_workbooks").select("*").order("name"),
    db.from("profiles").select("id,full_name,role,also_custodian").order("full_name"),
    // funds that keep their ledger in the app only have no workbook; they are listed as "fund:<id>"
    (db as unknown as SupabaseClient<WorkflowDatabase>).from("funds").select("id,name").eq("sheet_ledger", false).order("name"),
  ]);
  if (workbooks.error || profiles.error || databaseFunds.error)
    throw new Error("Could not load the Accounting dashboard.");
  // hand edits in the sheet that the app followed or could not follow: the last 30 days, and anything still open
  const sinceEdits = daysAgoIso(30);
  const sheetEdits = await (db as unknown as SupabaseClient<WorkflowDatabase>)
    .from("sheet_edit_log")
    .select("id,kind,summary,applied,detected_at,resolved_at")
    .or(`and(applied.eq.false,resolved_at.is.null),and(applied.eq.true,detected_at.gte.${sinceEdits})`)
    .order("detected_at", { ascending: false })
    .limit(30);
  const { filters, error } = normalized;
  const books = workbooks.data as Workbook[];
  // every place records can belong to: the sheet workbooks, and the database-only funds
  const bookOptions = [
    ...books.map((book) => ({ id: book.id, name: book.name, catalog: book.catalog as unknown as SheetTab[] })),
    ...(databaseFunds.data ?? []).map((fund) => ({ id: `fund:${fund.id}`, name: fund.name, catalog: [] as SheetTab[] })),
  ];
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
      <div className="space-y-6">
        <PageHeader
          title="Accounting"
          description="Combined PCF records across all Google workbooks."
        />
        <Alert variant="destructive">
          <AlertTitle>Check the filters</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href="/accounting" />}
        >
          Reset filters
        </Button>
      </div>
    );
  const report = await loadAccountingReport(filters);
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
  const pending = await pendingQuery;
  if (pending.error)
    throw new Error("Could not read the replenishment markers.");
  const periodLabel =
    filters.date_status === "missing"
      ? "Entries without valid dates"
      : filters.period === "all"
        ? "All history"
        : `${filters.from ? formatDate(filters.from) : "Beginning"} – ${filters.to ? formatDate(filters.to) : "Latest"}`;
  const selectedBook = bookOptions.find((book) => book.id === filters.book);
  // A record from the app opens its liquidation; one from the sheet copy opens its row in the sheet.
  const rowLink = (row: (typeof report.rows)[number]) =>
    row.liquidation_id
      ? `/liquidations/${row.liquidation_id}`
      : `https://docs.google.com/spreadsheets/d/${row.spreadsheet_id}/edit#gid=${row.sheet_id}&range=A${row.source_row}`;
  const rowLabel = (row: (typeof report.rows)[number]) =>
    row.liquidation_id ? `${row.sheet_name} · entry ${row.source_row}` : `${row.sheet_name} · row ${row.source_row}`;
  const lastPage = Math.max(1, Math.ceil(report.totals.expense_count / 50));
  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting"
        description="Expense records and sheet balances across every PCF workbook."
        actions={
          <>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/accounting/workbooks" />}
            >
              <Settings2 />
              Workbook assignments
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/accounting/export" />}
            >
              <FileSpreadsheet />
              Excel ledger export
            </Button>
            <PrintButton />
          </>
        }
      />
      <Alert>
        <AlertTitle>
          {filters.source === "sheet" ? "Showing the Google Sheet copy" : "Showing the app's own records"}
        </AlertTitle>
        <AlertDescription>
          {filters.source === "sheet" ? (
            <>
              <span className="max-sm:hidden">These figures come from the copy of the sheet that Grokbot brings back after each approved liquidation, so they can be behind or include rows typed by hand.{" "}</span>
              <Link className="tap-link underline" href={accountingUrl(filters, { source: "database", tab: "", page: 1 })}>Show the app&apos;s records</Link>
            </>
          ) : (
            <>
              <span className="max-sm:hidden">Every approved liquidation, as soon as it is approved. Nothing waits for the Google Sheet, and funds with no sheet are included. Each entry opens its liquidation.{" "}</span>
              <Link className="tap-link underline" href={accountingUrl(filters, { source: "sheet", page: 1 })}>Compare with the Google Sheet copy</Link>
            </>
          )}
        </AlertDescription>
      </Alert>
      <AccountingFilterForm
        key={JSON.stringify(filters)}
        filters={filters}
        books={bookOptions}
        custodians={profiles.data
          .filter(
            (person) =>
              person.role === "custodian" ||
              person.also_custodian ||
              books.some((book) => book.custodian_id === person.id),
          )
          .map((person) => ({ id: person.id, name: person.full_name }))}
        categories={report.categories}
        companies={report.companies}
      />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-medium">
            {selectedBook?.name ?? "All workbooks"} ·{" "}
            {filters.custodian === "unassigned"
              ? "Unassigned workbooks"
              : people.get(filters.custodian) || "All custodians"}
          </p>
          <p className="text-sm text-muted-foreground">{periodLabel}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card className="border-t-4 border-t-blue-500 bg-blue-50/60 dark:bg-blue-950/20">
          <CardHeader>
            <CardDescription>Total recorded spending</CardDescription>
            <CardTitle className="text-lg break-words sm:text-2xl">
              <MoneyText value={report.totals.amount} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground max-sm:hidden">
            OUT amounts across every matching entry
          </CardContent>
        </Card>
        <Card className="border-t-4 border-t-violet-500 bg-violet-50/60 dark:bg-violet-950/20">
          <CardHeader>
            <CardDescription>Expense entries</CardDescription>
            <CardTitle className="text-lg break-words tabular-nums sm:text-2xl">
              {report.totals.expense_count.toLocaleString()}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground max-sm:hidden">
            {report.totals.vouchers} voucher references ·{" "}
            {report.totals.suppliers} suppliers
          </CardContent>
        </Card>
        <Card className="border-t-4 border-t-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/20">
          <CardHeader>
            <CardDescription>CE expenses</CardDescription>
            <CardTitle className="text-lg break-words sm:text-2xl">
              <MoneyText value={report.totals.ce_amount} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground max-sm:hidden">
            Exact CE tags from the workbooks
          </CardContent>
        </Card>
        <Card className="border-t-4 border-t-amber-500 bg-amber-50/60 dark:bg-amber-950/20">
          <CardHeader>
            <CardDescription>NCE expenses</CardDescription>
            <CardTitle className="text-lg break-words sm:text-2xl">
              <MoneyText value={report.totals.nce_amount} />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground max-sm:hidden">
            Exact NCE tags from the workbooks
          </CardContent>
        </Card>
      </div>
      {report.totals.missing_receipt_numbers ||
      report.totals.missing_tags ||
      report.undated_scope ? (
        <Alert>
          <AlertTitle>Records to check</AlertTitle>
          <AlertDescription>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {report.totals.missing_receipt_numbers ? (
                <Link
                  className="tap-link underline"
                  href={accountingUrl(filters, { receipt: "missing", page: 1 })}
                >
                  {report.totals.missing_receipt_numbers} entries without
                  receipt numbers
                </Link>
              ) : null}
              {report.totals.missing_tags ? (
                <span>{report.totals.missing_tags} entries without tags</span>
              ) : null}
              {report.undated_scope ? (
                <Link
                  className="tap-link underline"
                  href={accountingUrl(filters, {
                    period: "all",
                    date_status: "missing",
                    page: 1,
                  })}
                >
                  {report.undated_scope} undated entries in this search scope
                </Link>
              ) : null}
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      <SheetEditsPanel edits={sheetEdits.data ?? []} />
      <PhoneCollapse anchor="breakdowns" title="Spending breakdowns" hint="By workbook, by month and by expense tag">
        <SpendingCharts report={report} books={bookOptions} filters={filters} />
      </PhoneCollapse>
      <nav
        aria-label="Accounting sections"
        className="flex flex-wrap gap-2 max-sm:hidden print:hidden"
      >
        {[
          ["expenses", "Expense records"],
          ["workbooks", "Workbook balances"],
          ["breakdowns", "Spending breakdowns"],
        ].map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant="outline"
            nativeButton={false}
            render={<a href={`#${id}`} />}
          >
            <ArrowDown />
            {label}
          </Button>
        ))}
      </nav>
      <section id="expenses" className="scroll-mt-20 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Expense records</h2>
            <p className="text-sm text-muted-foreground">
              {report.totals.expense_count} matching entries · Page{" "}
              {filters.page} of {lastPage}
            </p>
          </div>
          <div className="print:hidden">
            <AccountingExportButton
              disabled={!report.totals.expense_count}
              url={accountingUrl(filters, {}, "/api/accounting/export")}
            />
          </div>
        </div>
        {report.hidden_copies ? (
          <p className="text-sm text-muted-foreground">
            {report.hidden_copies} exact copies across tabs hidden.{" "}
            <Link
              className="tap-link underline"
              href={accountingUrl(filters, { repeats: true, page: 1 })}
            >
              Include source copies
            </Link>
          </p>
        ) : null}
        <ResponsiveList
          rows={report.rows}
          getRowKey={(row) =>
            `${row.book_id}:${row.sheet_id}:${row.source_row}`
          }
          columns={[
            {
              key: "source",
              header: "Source",
              cell: (row) => (
                <div className="space-y-1">
                  <a
                    className="font-medium underline underline-offset-4"
                    target="_blank"
                    rel="noreferrer"
                    href={rowLink(row)}
                  >
                    {row.workbook_name}
                  </a>
                  <p className="max-w-40 whitespace-normal text-xs text-muted-foreground">
                    {rowLabel(row)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {row.custodian_name ?? "Unassigned"}
                  </p>
                </div>
              ),
            },
            {
              key: "date",
              header: "Date / documents",
              cell: (row) => (
                <div className="space-y-1">
                  <p className="whitespace-nowrap">
                    {row.expense_date
                      ? formatDate(row.expense_date)
                      : "Date missing"}
                  </p>
                  <p className="font-mono text-xs">
                    {row.voucher || "Voucher not recorded"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Receipt {row.receipt_number || "not recorded"}
                  </p>
                </div>
              ),
            },
            {
              key: "particulars",
              header: "Particulars / tag",
              className: "min-w-48 max-w-sm whitespace-normal",
              cell: (row) => (
                <div className="space-y-2">
                  <p className="whitespace-pre-wrap">{row.particulars}</p>
                  <Badge variant="outline">
                    {row.category || "Unclassified"}
                  </Badge>
                  <p className="text-xs text-muted-foreground">
                    {row.company}
                    {row.plate ? ` · ${row.plate}` : ""}
                  </p>
                </div>
              ),
            },
            {
              key: "supplier",
              header: "People / supplier",
              cell: (row) => (
                <div className="max-w-48 space-y-1 whitespace-normal">
                  <p>{row.person || "Person not recorded"}</p>
                  <p className="text-sm text-muted-foreground">
                    {row.supplier || "Supplier not recorded"}
                  </p>
                  {row.tin ? (
                    <p className="text-xs text-muted-foreground">
                      TIN {row.tin}
                    </p>
                  ) : null}
                  {row.address ? (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground">
                        Supplier address
                      </summary>
                      {row.address}
                    </details>
                  ) : null}
                </div>
              ),
            },
            {
              key: "amount",
              header: "Amount",
              headerClassName: "text-right",
              className: "text-right whitespace-nowrap",
              cell: (row) => <MoneyText value={row.amount} />,
            },
          ]}
          renderCard={(row) => (
            <Card>
              <CardHeader>
                <CardTitle className="flex flex-wrap justify-between gap-2">
                  <span className="min-w-0 break-words font-mono">
                    {row.voucher || "Expense"}
                  </span>
                  <MoneyText value={row.amount} className="whitespace-nowrap" />
                </CardTitle>
                <CardDescription>
                  {row.expense_date
                    ? formatDate(row.expense_date)
                    : "Date missing"}{" "}
                  · {row.category || "Unclassified"}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="break-words whitespace-pre-wrap">
                  {row.particulars}
                </p>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  {[
                    ["Point person", row.person],
                    ["Supplier", row.supplier],
                    ["Receipt number", row.receipt_number],
                    ["Plate", row.plate],
                    ["TIN", row.tin],
                    ["Company", row.company],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-xs text-muted-foreground">{label}</dt>
                      <dd className="break-words">{value || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <a
                  className="block break-words text-sm underline underline-offset-4"
                  target="_blank"
                  rel="noreferrer"
                  href={rowLink(row)}
                >
                  {row.workbook_name} · {rowLabel(row)}
                </a>
                <p className="text-xs text-muted-foreground">
                  Custodian {row.custodian_name ?? "Unassigned"}
                </p>
              </CardContent>
            </Card>
          )}
          empty={
            <EmptyState
              icon={Files}
              title="No matching expenses"
              description="Change the period or the filters."
            />
          }
        />
        <div className="flex justify-between gap-3 print:hidden">
          {filters.page > 1 ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link
                  href={accountingUrl(filters, { page: filters.page - 1 })}
                />
              }
            >
              Previous
            </Button>
          ) : (
            <span />
          )}
          {filters.page < lastPage ? (
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link
                  href={accountingUrl(filters, { page: filters.page + 1 })}
                />
              }
            >
              Next
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Totals cover all matching entries. Printing shows this page. CSV
          exports all filtered entries. Consolidation hides exact copies across
          sheet tabs only when a dated voucher or receipt reference matches.
          Repeated lines within one tab are retained.
        </p>
      </section>
      <section id="workbooks" className="scroll-mt-20">
        <PhoneCollapse anchor="workbooks" title="Workbook balances" hint="Ledger balance and cash on hand of each workbook">
          <WorkbookOverview books={scopedBooks} people={people} report={report} canRead={viewer.role === "admin" || viewer.role === "accounting"} />
        </PhoneCollapse>
      </section>
      {pending.data.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Replenishment markers not written yet</CardTitle>
            <CardDescription>
              {pending.count} approved {pending.count === 1 ? "replenishment is" : "replenishments are"} waiting for the green marker in the Google Sheet. Until it is written, new liquidations of the same fund wait.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pending.data.map((item) => (
              <div key={item.id} className="space-y-2 border-t pt-3">
                <Link
                  className="tap-link text-sm underline"
                  href={`/replenishments/${item.replenishment_id}`}
                >
                  {item.target_name ?? "Open the replenishment"}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {item.error ?? "Grokbot has not finished it yet."}
                </p>
                <RolloverRetry id={item.replenishment_id} />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
