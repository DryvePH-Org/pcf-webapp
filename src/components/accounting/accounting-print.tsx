import Link from "@/components/shared/link";
import { Files } from "lucide-react";

import { SpendingCharts } from "@/components/accounting/spending-charts";
import { WorkbookOverview } from "@/components/accounting/workbook-overview";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { ResponsiveList } from "@/components/shared/responsive-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { accountingUrl, rowSource, type AccountingFilters, type AccountingReport, type AccountingRow } from "@/lib/accounting";
import { formatDate } from "@/lib/dates";
import type { Workbook } from "@/lib/sheets/types";

/** The printed Accounting report. It stays as it always was, in English; the screen has its own layout. */
export function AccountingPrint({ report, filters, books, workbooks, people, periodLabel, pending }: {
  report: AccountingReport;
  filters: AccountingFilters;
  /** every place records can belong to, with its name */
  books: { id: string; name: string }[];
  /** the Google workbooks in this selection */
  workbooks: Workbook[];
  people: Map<string, string>;
  periodLabel: string;
  pending: { count: number | null; rows: { id: string; replenishment_id: string; target_name: string | null; error: string | null }[] };
}) {
  const selectedBook = books.find((book) => book.id === filters.book);
  // A record from the app opens its liquidation; one from the sheet copy opens its row in the sheet.
  const rowLink = rowSource;
  const rowLabel = (row: AccountingRow) =>
    row.liquidation_id ? `${row.sheet_name} · entry ${row.source_row}` : `${row.sheet_name} · row ${row.source_row}`;
  const lastPage = Math.max(1, Math.ceil(report.totals.expense_count / 50));
  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting"
        description="Expense records and sheet balances across every PCF workbook."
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
        <Card className="border-t-4 border-t-emerald-500 bg-emerald-50/60 dark:bg-good-soft">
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
        <Card className="border-t-4 border-t-amber-500 bg-amber-50/60 dark:bg-wait-soft">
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
      <SpendingCharts report={report} books={books} filters={filters} />
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Expense records</h2>
            <p className="text-sm text-muted-foreground">
              {report.totals.expense_count} matching entries · Page{" "}
              {filters.page} of {lastPage}
            </p>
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
        <p className="text-xs text-muted-foreground">
          Totals cover all matching entries. Printing shows this page. CSV
          exports all filtered entries. Consolidation hides exact copies across
          sheet tabs only when a dated voucher or receipt reference matches.
          Repeated lines within one tab are retained.
        </p>
      </section>
      <section>
        <WorkbookOverview books={workbooks} people={people} report={report} />
      </section>
      {pending.rows.length ? (
        <Card>
          <CardHeader>
            <CardTitle>Replenishment markers not written yet</CardTitle>
            <CardDescription>
              {pending.count} approved {pending.count === 1 ? "replenishment is" : "replenishments are"} waiting for the green marker in the Google Sheet. Until it is written, new liquidations of the same fund wait.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pending.rows.map((item) => (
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
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
