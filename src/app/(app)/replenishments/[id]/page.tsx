import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, XCircle } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { MoneyText } from "@/components/shared/money-text";
import { ReplenishmentStatusBadge } from "@/components/shared/replenishment-status-badge";
import {
  ResponsiveList,
  type ResponsiveListColumn,
} from "@/components/shared/responsive-list";
import { ReplenishmentActions } from "@/components/replenishments/replenishment-actions";
import { RemoveVouchersButton } from "@/components/replenishments/remove-vouchers-button";
import { ReplenishmentPrint } from "@/components/replenishments/replenishment-print";
import type { ReplenishmentVoucherRow } from "@/components/replenishments/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Callout } from "@/components/shared/callout";
import { EncodingReport } from "@/components/sheets/encoding-report";
import { RolloverRetry } from "@/components/sheets/rollover-retry";
import { replenishmentEncoding, unencodedLiquidations } from "@/lib/sheets/encoding";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime, todayInAppTz } from "@/lib/dates";
import { formatPHP } from "@/lib/money";
import { deadlineLabel } from "@/lib/replenishment-deadline";
import { describeScope } from "@/lib/replenishment-scope";
import { buildReplenishmentTimeline } from "@/lib/replenishment-timeline";
import { ReplenishmentTimeline } from "@/components/replenishments/replenishment-timeline";
import { MoneyTrailPanel } from "@/components/dashboard/money-trail-panel";
import { loadMoneyTrails } from "@/lib/money-trail-load";
import { isReplenishmentStatus } from "@/lib/replenishment-status";
import { createClient } from "@/lib/supabase/server";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReplenishmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser("/replenishments");
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();

  const supabase = await createClient();
  const { data: replenishment, error } = await supabase
    .from("replenishments")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!replenishment) notFound();

  const { data: snapshots, error: snapshotError } = await supabase.from("replenishment_items").select("voucher_id,liquidation_id,amount").eq("replenishment_id", id);
  if (snapshotError) throw new Error(snapshotError.message);
  const snapshotByVoucher = new Map(snapshots.map(item => [item.voucher_id, item]));
  const liquidationIds = snapshots.map(item => item.liquidation_id).filter((value): value is string => Boolean(value));
  const { data: expenseLines, error: expenseError } = await supabase.from("liquidation_items").select("liquidation_id,amount,category_id").in("liquidation_id", liquidationIds);
  if (expenseError) throw new Error(expenseError.message);

  const workflow = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  const receipts = await workflow.from("liquidation_receipt_lines").select("*").in("liquidation_id",liquidationIds);
  if (receipts.error) throw new Error(receipts.error.message);
  const stages = replenishment as typeof replenishment & {approver_due_at:string|null;approver_id:string|null;approver_approved_at:string|null;paid_by:string|null;paid_at:string|null;handed_over_on:string|null;handed_over_amount:number|null;handover_note:string|null;marker_number:number|null};
  const profileIds = [
    stages.approver_id,
    stages.paid_by,
    replenishment.requested_by,
    replenishment.reviewed_by,
  ].filter((value): value is string => Boolean(value));

  const [
    fundResult,
    vouchersResult,
    categoriesResult,
    profilesResult,
  ] = await Promise.all([
    workflow
      .from("funds")
      .select("name, amount, sheet_ledger")
      .eq("id", replenishment.fund_id)
      .maybeSingle(),
    supabase
      .from("vouchers")
      .select(
        "id, pcv_number, voucher_date, payee, particulars, amount, category_id, receipt_path, no_receipt_reason, voucher_items(amount, category_id)",
      )
      .in("id", snapshots.map(item => item.voucher_id))
      .order("voucher_date", { ascending: true })
      .order("pcv_number", { ascending: true }),
    supabase.from("categories").select("id, name"),
    supabase.from("profiles").select("id, full_name").in("id", profileIds),
  ]);

  if (fundResult.error) throw new Error(fundResult.error.message);
  if (vouchersResult.error) throw new Error(vouchersResult.error.message);
  if (categoriesResult.error) throw new Error(categoriesResult.error.message);
  if (profilesResult.error) throw new Error(profilesResult.error.message);

  const vouchersData = vouchersResult.data;
  const profileNames = new Map(
    profilesResult.data.map((profile) => [profile.id, profile.full_name]),
  );
  const categoryNames = new Map(
    categoriesResult.data.map((category) => [category.id, category.name]),
  );

  const receiptUrls = new Map<string, string | null>();
  await Promise.all(
    vouchersData.map(async (voucher) => {
      if (!voucher.receipt_path) {
        receiptUrls.set(voucher.id, null);
        return;
      }
      const { data: signed } = await supabase.storage
        .from("receipts")
        .createSignedUrl(voucher.receipt_path, 3600);
      receiptUrls.set(voucher.id, signed?.signedUrl ?? null);
    }),
  );

  const vouchers: ReplenishmentVoucherRow[] = vouchersData.map((voucher) => {
    const snapshot = snapshotByVoucher.get(voucher.id);
    const actualLines = expenseLines.filter(line => line.liquidation_id === snapshot?.liquidation_id);
    const legacyLines = (
      snapshot?.liquidation_id ? actualLines : voucher.voucher_items.length
        ? voucher.voucher_items
        : [{ amount: voucher.amount, category_id: voucher.category_id }]
    ).map((line) => ({
      amount: String(line.amount),
      category_name: categoryNames.get(line.category_id) ?? "—",
    }));
    const receiptLines = (receipts.data??[]).filter(line=>line.liquidation_id===snapshot?.liquidation_id);
    const lines = receiptLines.length ? receiptLines.map(line=>({amount:String(line.amount),category_name:line.tag})) : legacyLines;
    const distinct = new Set(lines.map((line) => line.category_name));
    return {
      id: voucher.id,
      liquidation_id: snapshot?.liquidation_id ?? null,
      advance_amount: String(voucher.amount),
      pcv_number: voucher.pcv_number,
      voucher_date: voucher.voucher_date,
      payee: voucher.payee,
      particulars: voucher.particulars,
      amount: String(snapshot?.amount ?? voucher.amount),
      category_id: voucher.category_id,
      category_name:
        distinct.size > 1
          ? "Multiple categories"
          : (lines[0]?.category_name ?? "—"),
      lines,
      receipt_url: receiptUrls.get(voucher.id) ?? null,
      no_receipt_reason: voucher.no_receipt_reason,
    };
  });

  const categoryTotals = buildCategoryTotals(vouchers);
  // What this report covers, and what was recorded after it (those expenses count toward the next replenishment)
  const sortedPcv = vouchers.map((voucher) => voucher.pcv_number).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sortedDates = vouchers.map((voucher) => voucher.voucher_date).sort();
  const openVouchers = await supabase.from("vouchers").select("id").eq("fund_id", replenishment.fund_id).is("replenishment_id", null);
  const openIds = (openVouchers.data ?? []).map((row) => row.id);
  const laterLiquidations = openIds.length
    ? await supabase.from("liquidations").select("total_spent").eq("status", "approved").gt("reviewed_at", replenishment.created_at).in("voucher_id", openIds)
    : { data: [] as { total_spent: number }[] };
  const scope = describeScope({
    voucherCount: vouchers.length,
    entryCount: vouchers.reduce((count, voucher) => count + Math.max(1, voucher.lines.length), 0),
    firstPcv: sortedPcv[0] ?? null,
    lastPcv: sortedPcv[sortedPcv.length - 1] ?? null,
    firstDate: sortedDates[0] ?? null,
    lastDate: sortedDates[sortedDates.length - 1] ?? null,
    preparedOn: replenishment.created_at,
    total: String(replenishment.total),
    later: { count: (laterLiquidations.data ?? []).length, amount: String((laterLiquidations.data ?? []).reduce((sum, row) => sum + Number(row.total_spent), 0).toFixed(2)) },
  });
  const fundName = fundResult.data?.name ?? "—";
  const requestedByName = replenishment.requested_by
    ? (profileNames.get(replenishment.requested_by) ?? "—")
    : "—";
  const reviewedByName = replenishment.reviewed_by
    ? (profileNames.get(replenishment.reviewed_by) ?? "—")
    : null;
  const keepsSheet = fundResult.data?.sheet_ledger !== false;
  const markerEncoding = await replenishmentEncoding(id);
  const timeline = buildReplenishmentTimeline({
    status: replenishment.status,
    total: String(replenishment.total),
    preparedBy: replenishment.requested_by ? (profileNames.get(replenishment.requested_by) ?? "—") : "—",
    preparedAt: replenishment.created_at,
    reviewedBy: replenishment.reviewed_by ? (profileNames.get(replenishment.reviewed_by) ?? "—") : null,
    reviewedAt: replenishment.reviewed_at,
    reviewNote: replenishment.review_note,
    approvedBy: stages.approver_id ? (profileNames.get(stages.approver_id) ?? "—") : null,
    approvedAt: stages.approver_approved_at,
    marker: markerEncoding
      ? { state: markerEncoding.state, number: markerEncoding.summary.replenishmentNumber, at: markerEncoding.updatedAt, error: markerEncoding.error }
      : null,
    handedOverOn: stages.handed_over_on,
    handedOverAmount: stages.handed_over_amount === null ? null : String(stages.handed_over_amount),
    handoverNote: stages.handover_note,
    recordedBy: stages.paid_by ? (profileNames.get(stages.paid_by) ?? "Accounting") : null,
    recordedAt: stages.paid_at,
  });
  const moneyTrail = (await loadMoneyTrails([{ id: replenishment.fund_id, amount: Number(fundResult.data?.amount ?? 0) }])).get(replenishment.fund_id) ?? null;
  const unencoded = ["submitted", "accounting_approved"].includes(replenishment.status)
    ? await unencodedLiquidations(id)
    : [];
  const status = isReplenishmentStatus(replenishment.status)
    ? replenishment.status
    : "draft";

  const columns: ResponsiveListColumn<ReplenishmentVoucherRow>[] = [
    {
      key: "pcv",
      header: "PCV number",
      cell: (voucher) => (
        <Link
          href={`/vouchers/${voucher.id}`}
          className="font-medium hover:underline"
        >
          {voucher.pcv_number}
        </Link>
      ),
    },
    {
      key: "date",
      header: "Date",
      cell: (voucher) => formatDate(voucher.voucher_date),
    },
    { key: "payee", header: "Payee", cell: (voucher) => voucher.payee },
    {
      key: "category",
      header: "Category",
      cell: (voucher) => voucher.category_name,
    },
    {
      key: "advance",
      header: "Advance",
      cell: voucher => <MoneyText value={voucher.advance_amount} />,
    },
    {
      key: "receipt",
      header: "Receipt",
      cell: (voucher) => <ReceiptThumb voucher={voucher} />,
    },
    {
      key: "amount",
      header: "Actual expense",
      headerClassName: "text-right",
      className: "text-right",
      cell: (voucher) => <MoneyText value={voucher.amount} />,
    },
  ];

  return (
    <>
      <div className="space-y-6 print:hidden">
        <PageHeader
          title={replenishment.request_no}
          description={`${fundName} · requested ${formatDateTime(replenishment.created_at)}`}
          actions={
            <>
              <ReplenishmentStatusBadge status={status} />
              {keepsSheet && stages.marker_number ? (
                <Button variant="outline" nativeButton={false} render={<Link href={`/replenishments/summary?fund=${replenishment.fund_id}&for=${stages.marker_number}`} />}>
                  Summary of accounts
                </Button>
              ) : null}
              <PrintButton />
              <CsvExportButton filename={`${replenishment.request_no}.csv`} header={["PCV", "Payee", "Advance", "Actual expenses", "Liquidation"]} rows={vouchers.map(v => [v.pcv_number, v.payee, v.advance_amount, v.amount, v.liquidation_id ? "Approved and settled" : "Legacy record"])} />
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/replenishments" />}
              >
                Back
              </Button>
            </>
          }
        />

        {/* The buttons come first, above the details, so nobody scrolls past the vouchers to find them. */}
        <ReplenishmentActions
          replenishment={{
            id: replenishment.id,
            status,
            requested_by: replenishment.requested_by,
            reviewed_by: replenishment.reviewed_by,
            approver_id: stages.approver_id,
            total: String(replenishment.total),
            deadline: status === "accounting_approved" && stages.approver_due_at ? deadlineLabel(new Date(stages.approver_due_at), new Date()) : null,
            created_at: replenishment.created_at,
          }}
          today={todayInAppTz()}
          viewer={{ id: user.id, role: user.role }}
        />

        {(status === "draft" || status === "submitted") && (replenishment.requested_by === user.id || user.role === "admin") ? (
          <div className="print:hidden">
            <RemoveVouchersButton
              replenishmentId={replenishment.id}
              vouchers={vouchers.map((voucher) => ({
                id: voucher.id,
                pcv_number: voucher.pcv_number,
                payee: voucher.payee,
                voucher_date: voucher.voucher_date,
                amount: voucher.amount,
              }))}
            />
          </div>
        ) : null}

        {status === "submitted" ? (
          <Callout tone="info" title="Waiting for Accounting&apos;s review">
            The fund&apos;s budget does not change yet. Nothing moves until the cash is handed over.
          </Callout>
        ) : null}

        {status === "accounting_approved" ? (
          <Callout tone="info" title="Accounting approved. Waiting for the approver">
            After the approver approves, {keepsSheet ? "Grokbot adds the green marker to the Google Sheet by itself, and " : ""}Accounting hands the cash to the custodian. The fund&apos;s budget does not change yet.
            {stages.approver_due_at ? <> The approver has 24 hours, until {formatDateTime(stages.approver_due_at)}; after that the app reminds them every hour on Telegram.</> : null}
          </Callout>
        ) : null}

        {status === "approved" ? (
          <Callout tone="warning" title="Approved. Next: confirm the cash was handed to the custodian">
            The fund&apos;s budget in the app comes back only when Accounting presses <strong>Confirm cash handed to custodian</strong>. Until then the app still counts the vouchers in this replenishment as cash out.{keepsSheet ? " The green marker in the Google Sheet does not wait for the cash: Grokbot adds it as soon as the approver approves." : ""}
          </Callout>
        ) : null}

        {unencoded.length > 0 ? (
          <Callout tone="warning" title="Waiting for Grokbot to write these liquidations to Google Sheets">
            {unencoded.map(item => item.pcv_number).join(", ")}. The green replenishment marker has to come after these entries in the sheet, so approval is paused until Grokbot has written them. They are listed on each liquidation page, where the custodian can retry.
          </Callout>
        ) : null}

        {status === "rejected" ? (
          <Alert variant="destructive">
            <XCircle />
            <AlertTitle>Rejected by accounting</AlertTitle>
            <AlertDescription>
              {replenishment.review_note ?? "This request was rejected."} The
              vouchers were returned to the pool and can be bundled into a new
              request.
              {stages.marker_number ? (
                <>
                  {" "}Its green marker #{stages.marker_number} stays on the Google Sheet. The next approved
                  replenishment of this fund takes number #{stages.marker_number}, and Grokbot moves that marker
                  under its last line with the new amount.
                </>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        {status === "closed" ? (
          <Alert>
            <Lock />
            <AlertTitle>Closed and fund restored</AlertTitle>
            <AlertDescription>
              The included vouchers are closed and expected cash is back to the
              full fund amount.
            </AlertDescription>
          </Alert>
        ) : null}

        {vouchers.length > 0 ? (
          <Callout tone="info" title="What this report covers">
            <span className="block">{scope.covers}</span>
            <span className="mt-1 block font-medium">{scope.total}</span>
            {scope.later ? <span className="mt-1 block">{scope.later}</span> : null}
            <span className="mt-1 block text-muted-foreground">{scope.note}</span>
          </Callout>
        ) : null}

        <ReplenishmentTimeline steps={timeline} />

        {moneyTrail ? (
          <Card className="print:hidden">
            <CardContent>
              <MoneyTrailPanel trail={moneyTrail} />
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Included vouchers</CardTitle>
                <CardDescription>
                  {vouchers.length}{" "}
                  {vouchers.length === 1 ? "voucher" : "vouchers"} in this
                  request.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {vouchers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {status === "rejected"
                      ? "The vouchers were returned to the pool when this request was rejected."
                      : "No vouchers are linked to this request."}
                  </p>
                ) : (
                  <ResponsiveList
                    rows={vouchers}
                    columns={columns}
                    getRowKey={(voucher) => voucher.id}
                    renderCard={(voucher) => (
                      <Card>
                        <CardContent className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <Link
                              href={`/vouchers/${voucher.id}`}
                              className="font-medium hover:underline"
                            >
                              {voucher.pcv_number}
                            </Link>
                            <MoneyText
                              value={voucher.amount}
                              className="font-medium"
                            />
                          </div>
                          <p className="truncate text-sm text-muted-foreground">
                            {voucher.payee}
                          </p>
                          <div className="flex items-end justify-between gap-3 text-sm text-muted-foreground">
                            <div>
                              <p>{formatDate(voucher.voucher_date)}</p>
                              <p>{voucher.category_name}</p>
                            </div>
                            <ReceiptThumb voucher={voucher} />
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Totals by category</CardTitle>
                <CardDescription>
                  Only the expenses in this replenishment, grouped by category. Anything recorded after it was prepared is not counted here.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {categoryTotals.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No voucher totals to show.
                  </p>
                ) : (
                  <dl className="divide-y">
                    {categoryTotals.map((category) => (
                      <div
                        key={category.name}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <dt>
                          {category.name}
                          <span className="ml-2 text-xs text-muted-foreground">
                            {category.count}{" "}
                            {category.count === 1 ? "expense" : "expenses"}
                          </span>
                        </dt>
                        <dd>
                          <MoneyText value={category.amount} />
                        </dd>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-3 py-2 text-sm font-semibold">
                      <dt>Total</dt>
                      <dd>
                        <MoneyText value={String(replenishment.total)} />
                      </dd>
                    </div>
                  </dl>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Request</CardTitle>
                <CardDescription>{fundName}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg bg-muted/40 px-4 py-3">
                  <p className="text-xs text-muted-foreground">Total</p>
                  <MoneyText
                    value={String(replenishment.total)}
                    className="font-heading text-2xl font-semibold"
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    {vouchers.length}{" "}
                    {vouchers.length === 1 ? "voucher" : "vouchers"}
                  </p>
                </div>

                <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-1">
                  <Detail
                    label="Requested by"
                    value={`${requestedByName} · ${formatDateTime(replenishment.created_at)}`}
                  />
                  <Detail
                    label="Accounting review"
                    value={
                      reviewedByName
                        ? `${reviewedByName}${
                            replenishment.reviewed_at
                              ? ` · ${formatDateTime(replenishment.reviewed_at)}`
                              : ""
                          }`
                        : "Not yet reviewed"
                    }
                  />
                  <Detail label="Approver approval" value={stages.approver_id ? `${profileNames.get(stages.approver_id)??'Approver'} · ${stages.approver_approved_at?formatDateTime(stages.approver_approved_at):''}` : replenishment.status === "closed" ? "Not recorded on legacy request" : "Awaiting approval"}/>
                  <Detail label="Cash handover" value={stages.paid_by ? `${profileNames.get(stages.paid_by)??'Accounting'} · ${stages.paid_at?formatDateTime(stages.paid_at):''}` : "Not recorded"}/>
                </dl>

                {replenishment.review_note ? (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Review note
                    </p>
                    <p className="text-sm whitespace-pre-wrap">
                      {replenishment.review_note}
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {markerEncoding ? (
              <EncodingReport
                title="Green marker in Google Sheets"
                kind="marker"
                info={markerEncoding}
                workbook={markerEncoding.workbook}
                worksheet={markerEncoding.worksheet}
                sheetUrl={markerEncoding.sheetUrl}
              >
                {markerEncoding.state === "attention" ? (
                  user.role === "admin" || user.role === "accounting"
                    ? <RolloverRetry id={id} />
                    : <p className="text-sm text-muted-foreground">Accounting can retry it here, and the custodian from the Sheet queue.</p>
                ) : null}
              </EncodingReport>
            ) : status === "approved" && keepsSheet ? (
              <Callout tone="info" title="The green marker has not been sent to Grokbot yet">
                This usually takes a few seconds after the approval. Refresh the page; if it stays like this, tell an administrator.
              </Callout>
            ) : null}

          </div>
        </div>
      </div>

      <div className="hidden print:block">
        <div className="hidden print:block text-sm">Approver {stages.approver_id?profileNames.get(stages.approver_id):replenishment.status==='closed'?'Not recorded':'Pending'} · Cash handed over {stages.handed_over_on?`${formatDate(stages.handed_over_on)} · ${formatPHP(stages.handed_over_amount??replenishment.total)} (recorded ${stages.paid_at?formatDateTime(stages.paid_at):''})`:stages.paid_at?formatDateTime(stages.paid_at):'Not recorded'}</div>
        <ReplenishmentPrint
          requestNo={replenishment.request_no}
          fundName={fundName}
          createdAt={replenishment.created_at}
          status={status}
          total={String(replenishment.total)}
          vouchers={vouchers.map((voucher) => ({
            pcv_number: voucher.pcv_number,
            voucher_date: voucher.voucher_date,
            payee: voucher.payee,
            category_name: voucher.category_name,
            amount: voucher.amount,
            advance_amount: voucher.advance_amount,
          }))}
          categoryTotals={categoryTotals.map((category) => ({
            name: category.name,
            amount: category.amount,
          }))}
          requestedByName={requestedByName}
          reviewedByName={reviewedByName}
          reviewedAt={replenishment.reviewed_at}
          reviewNote={replenishment.review_note}
          scope={[scope.covers, scope.total, ...(scope.later ? [scope.later] : []), scope.note]}
        />
      </div>
    </>
  );
}

function ReceiptThumb({ voucher }: { voucher: ReplenishmentVoucherRow }) {
  if (voucher.liquidation_id) return <Link className="tap-link text-sm underline" href={`/liquidations/${voucher.liquidation_id}`}>Liquidation and receipts</Link>;
  if (!voucher.receipt_url) {
    return (
      <span
        className="text-xs text-muted-foreground"
        title={voucher.no_receipt_reason ?? undefined}
      >
        No receipt
      </span>
    );
  }

  return (
    <Link
      href={`/vouchers/${voucher.id}`}
      className="inline-block"
      aria-label={`View receipt for ${voucher.pcv_number}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={voucher.receipt_url}
        alt={`Receipt for ${voucher.pcv_number}`}
        className="h-10 w-10 rounded border object-cover"
        loading="lazy"
      />
    </Link>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function buildCategoryTotals(vouchers: ReplenishmentVoucherRow[]) {
  const totals = new Map<string, { count: number; centavos: number }>();
  for (const voucher of vouchers) {
    // A voucher counts once per category it touches; each line adds its own amount.
    const touched = new Set<string>();
    for (const line of voucher.lines) {
      const current = totals.get(line.category_name) ?? { count: 0, centavos: 0 };
      if (!touched.has(line.category_name)) {
        current.count += 1;
        touched.add(line.category_name);
      }
      current.centavos += Math.round(Number(line.amount) * 100);
      totals.set(line.category_name, current);
    }
  }

  return [...totals.entries()]
    .map(([name, total]) => ({
      name,
      count: total.count,
      amount: String(total.centavos / 100),
      centavos: total.centavos,
    }))
    .sort((a, b) => b.centavos - a.centavos);
}
