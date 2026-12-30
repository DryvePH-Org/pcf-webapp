import type { ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, Banknote, ChartBar, FileSpreadsheet, History, Info, ReceiptText, Scale } from "lucide-react";
import Link from "@/components/shared/link";
import { notFound } from "next/navigation";

import { MoneyTrailPanel } from "@/components/dashboard/money-trail-panel";
import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { IncludedVouchers } from "@/components/replenishments/included-vouchers";
import { RemoveVouchersButton } from "@/components/replenishments/remove-vouchers-button";
import { ReplenishmentActions } from "@/components/replenishments/replenishment-actions";
import { ReplenishmentPrint } from "@/components/replenishments/replenishment-print";
import { ReplenishmentTimeline } from "@/components/replenishments/replenishment-timeline";
import type { ReplenishmentVoucherRow } from "@/components/replenishments/types";
import { Callout } from "@/components/shared/callout";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { AmountBars, Fold, GlanceCard, GlanceGrid, type LineStep, Nothing, onHeroQuiet, Ring, sideButton, SplitBar, StepLine, topButtons, TurnCard } from "@/components/shared/glance";
import { EncodingReport } from "@/components/sheets/encoding-report";
import { RolloverRetry } from "@/components/sheets/rollover-retry";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime, todayInAppTz } from "@/lib/dates";
import { formatPHP, formatPHPBig } from "@/lib/money";
import { loadMoneyTrails } from "@/lib/money-trail-load";
import { categoryTotals as totalsByCategory, lineText, plateToShow, sumMoney } from "@/lib/replenishment-lines";
import { describeScope } from "@/lib/replenishment-scope";
import { isReplenishmentStatus, type ReplenishmentStatus } from "@/lib/replenishment-status";
import { buildReplenishmentTimeline, type TimelineState } from "@/lib/replenishment-timeline";
import { hoursUntil, replenishmentTurn, type Turn } from "@/lib/replenishment-turn";
import { replenishmentEncoding, unencodedLiquidations } from "@/lib/sheets/encoding";
import { createClient } from "@/lib/supabase/server";
import { ask } from "@/lib/together";
import { cn } from "@/lib/utils";
import type { WorkflowDatabase } from "@/lib/workflow";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ReplenishmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidPattern.test(id)) {
    await requireUser("/replenishments");
    notFound();
  }
  const supabase = await createClient();
  const workflow = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  // Asked while the person is checked; the database answers with their own access, and nothing is shown before the check.
  const asked = ask(supabase.from("replenishments").select("*").eq("id", id).maybeSingle());
  const included = ask(supabase.from("replenishment_items").select("voucher_id,liquidation_id,amount").eq("replenishment_id", id));
  const user = await requireUser("/replenishments");
  const messages = await getMessages();
  const w = messages.replenishments;
  const { data: replenishment, error } = await asked;

  if (error) throw new Error(error.message);
  if (!replenishment) notFound();

  // questions that need only the replenishment itself
  const fundAsked = ask(workflow.from("funds").select("name, amount, sheet_ledger").eq("id", replenishment.fund_id).maybeSingle());
  const markerAsked = ask(replenishmentEncoding(id));
  const trailAsked = ask(loadMoneyTrails([{ id: replenishment.fund_id, amount: ask(fundAsked.then((fund) => Number(fund.data?.amount ?? 0))) }]));
  const unencodedAsked = ask(["submitted", "accounting_approved"].includes(replenishment.status) ? unencodedLiquidations(id) : Promise.resolve([]));
  const laterAsked = ask((async () => {
    const open = await supabase.from("vouchers").select("id").eq("fund_id", replenishment.fund_id).is("replenishment_id", null);
    const openIds = (open.data ?? []).map((row) => row.id);
    return openIds.length
      ? await supabase.from("liquidations").select("total_spent").eq("status", "approved").gt("reviewed_at", replenishment.created_at).in("voucher_id", openIds)
      : { data: [] as { total_spent: number }[] };
  })());

  const { data: snapshots, error: snapshotError } = await included;
  if (snapshotError) throw new Error(snapshotError.message);
  const snapshotByVoucher = new Map(snapshots.map(item => [item.voucher_id, item]));
  const liquidationIds = snapshots.map(item => item.liquidation_id).filter((value): value is string => Boolean(value));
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
    { data: expenseLines, error: expenseError },
    receipts,
  ] = await Promise.all([
    fundAsked,
    supabase
      .from("vouchers")
      .select(
        "id, pcv_number, voucher_date, payee, particulars, amount, category_id, receipt_path, no_receipt_reason, voucher_items(particulars, amount, category_id, position)",
      )
      .in("id", snapshots.map(item => item.voucher_id))
      .order("voucher_date", { ascending: true })
      .order("pcv_number", { ascending: true }),
    supabase.from("categories").select("id, name"),
    supabase.from("profiles").select("id, full_name").in("id", profileIds),
    supabase.from("liquidation_items").select("liquidation_id,particulars,amount,category_id").in("liquidation_id", liquidationIds).order("position"),
    workflow.from("liquidation_receipt_lines").select("*").in("liquidation_id",liquidationIds).order("position"),
  ]);

  if (expenseError) throw new Error(expenseError.message);
  if (receipts.error) throw new Error(receipts.error.message);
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
        ? [...voucher.voucher_items].sort((a, b) => a.position - b.position)
        : [{ particulars: voucher.particulars, amount: voucher.amount, category_id: voucher.category_id }]
    ).map((line) => ({
      particulars: line.particulars,
      amount: String(line.amount),
      category_name: categoryNames.get(line.category_id) ?? "—",
      plate: null,
    }));
    const receiptLines = (receipts.data??[]).filter(line=>line.liquidation_id===snapshot?.liquidation_id);
    const lines = receiptLines.length
      ? receiptLines.map(line=>({particulars:line.particulars,amount:String(line.amount),category_name:line.tag,plate:plateToShow(line.plate,line.particulars)}))
      : legacyLines.length
        ? legacyLines
        : [{ particulars: voucher.particulars, amount: String(snapshot?.amount ?? voucher.amount), category_name: categoryNames.get(voucher.category_id) ?? "—", plate: null }];
    return {
      id: voucher.id,
      liquidation_id: snapshot?.liquidation_id ?? null,
      advance_amount: String(voucher.amount),
      pcv_number: voucher.pcv_number,
      voucher_date: voucher.voucher_date,
      payee: voucher.payee,
      particulars: voucher.particulars,
      amount: String(snapshot?.amount ?? voucher.amount),
      lines,
      receipt_url: receiptUrls.get(voucher.id) ?? null,
      no_receipt_reason: voucher.no_receipt_reason,
    };
  });

  const categoryTotals = totalsByCategory(vouchers);
  const expenseCount = vouchers.reduce((count, voucher) => count + voucher.lines.length, 0);
  // What this report covers, and what was recorded after it (those expenses count toward the next replenishment)
  const sortedPcv = vouchers.map((voucher) => voucher.pcv_number).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sortedDates = vouchers.map((voucher) => voucher.voucher_date).sort();
  const [laterLiquidations, markerEncoding, trails, unencoded] = await Promise.all([laterAsked, markerAsked, trailAsked, unencodedAsked]);
  const scopeInput = {
    voucherCount: vouchers.length,
    entryCount: expenseCount,
    firstPcv: sortedPcv[0] ?? null,
    lastPcv: sortedPcv[sortedPcv.length - 1] ?? null,
    firstDate: sortedDates[0] ?? null,
    lastDate: sortedDates[sortedDates.length - 1] ?? null,
    preparedOn: replenishment.created_at,
    total: String(replenishment.total),
    later: { count: (laterLiquidations.data ?? []).length, amount: String((laterLiquidations.data ?? []).reduce((sum, row) => sum + Number(row.total_spent), 0).toFixed(2)) },
  };
  // on paper it stays in English
  const scope = describeScope(scopeInput);
  const covers = describeScope(scopeInput, w.scope);
  const fundName = fundResult.data?.name ?? "—";
  const requestedByName = replenishment.requested_by
    ? (profileNames.get(replenishment.requested_by) ?? "—")
    : "—";
  const reviewedByName = replenishment.reviewed_by
    ? (profileNames.get(replenishment.reviewed_by) ?? "—")
    : null;
  const keepsSheet = fundResult.data?.sheet_ledger !== false;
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
  }, w.timeline);
  const moneyTrail = trails.get(replenishment.fund_id) ?? null;
  const status = isReplenishmentStatus(replenishment.status)
    ? replenishment.status
    : "draft";

  const now = new Date();
  const viewer = { id: user.id, role: user.role, approvesFunds: user.approvesFunds };
  const turn = replenishmentTurn({ status, fundId: replenishment.fund_id, requestedBy: replenishment.requested_by, reviewedBy: replenishment.reviewed_by, approverId: stages.approver_id }, viewer);
  const left = status === "accounting_approved" ? hoursUntil(stages.approver_due_at, now) : null;
  const say = sayNow({ status, turn, w: w.now, amount: formatPHPBig(replenishment.total), fund: fundName, preparer: requestedByName, blocked: !turn.approve && (user.role === "admin" || user.role === "approver"), note: replenishment.review_note, marker: stages.marker_number });
  // the biggest categories, and the rest together
  const top = categoryTotals.length > 4 ? categoryTotals.slice(0, 3) : categoryTotals;
  const others = categoryTotals.slice(top.length);
  const parts = [...top.map((category) => ({ label: category.name, amount: category.amount })), ...(others.length ? [{ label: w.otherAccounts, amount: sumMoney(others.map((category) => category.amount)) }] : [])];
  const steps = timeline
    .filter((step) => step.key !== "budget")
    .map((step): LineStep => ({ key: step.key, label: w.stepNames[step.key], state: STEP[step.state], at: step.at }));

  return (
    <>
      <div className="space-y-4 print:hidden">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Link href="/replenishments" className="tap-link inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline">
              <ArrowLeft className="size-4" aria-hidden />
              {w.back}
            </Link>
            <div className={topButtons}>
              {keepsSheet && stages.marker_number ? (
                <Button variant="outline" nativeButton={false} render={<Link href={`/replenishments/summary?fund=${replenishment.fund_id}&for=${stages.marker_number}`} />}>
                  <FileSpreadsheet />
                  {w.summary}
                </Button>
              ) : null}
              <PrintButton />
              <CsvExportButton label={w.exportCsv} filename={`${replenishment.request_no}.csv`} header={["PCV", "Date", "Payee", "Particulars", "Category", "Advance", "Actual expenses", "Liquidation"]} rows={vouchers.map(v => [v.pcv_number, v.voucher_date, v.payee, v.lines.map(lineText).join("; "), [...new Set(v.lines.map(line => line.category_name))].join("; "), v.advance_amount, v.amount, v.liquidation_id ? "Approved and settled" : "Legacy record"])} />
            </div>
          </div>
          <PageHeader title={replenishment.request_no} description={w.line(fundName, requestedByName, formatDateTime(replenishment.created_at))} />
        </div>

        {/* The buttons come first, above the details, so nobody scrolls past the vouchers to find them. */}
        <GlanceGrid early>
          <TurnCard
            {...say}
            mine={turn.mine}
            aside={left !== null ? <Ring onSolid={turn.mine} low={left <= 0} percent={left <= 0 ? 100 : (left / 24) * 100} big={String(Math.abs(left))} small={left > 0 ? w.hoursLeft : w.hoursLate} className="size-22" /> : null}
          >
            <ReplenishmentActions id={replenishment.id} total={String(replenishment.total)} prepared={replenishment.created_at.slice(0, 10)} today={todayInAppTz()} turn={turn}>
              {turn.edit ? (
                <RemoveVouchersButton
                  replenishmentId={replenishment.id}
                  className={cn(sideButton, turn.mine && onHeroQuiet)}
                  vouchers={vouchers.map(({ id: voucherId, pcv_number, payee, voucher_date, amount }) => ({ id: voucherId, pcv_number, payee, voucher_date, amount }))}
                />
              ) : null}
            </ReplenishmentActions>
          </TurnCard>
          <GlanceCard icon={Banknote} title={w.money} hint={w.moneyHint(vouchers.length, expenseCount)} width="main" value={formatPHPBig(replenishment.total)}>
            {parts.length ? <SplitBar parts={parts.map((part) => ({ label: part.label, value: Number(part.amount), text: formatPHPBig(Number(part.amount)) }))} /> : null}
          </GlanceCard>
        </GlanceGrid>

        {unencoded.length > 0 ? <Callout tone="warning" title={w.sheetWait}>{w.sheetWaitBody(unencoded.map((item) => item.pcv_number).join(", "))}</Callout> : null}

        <StepLine label={w.progress} steps={steps} words={w.stepState} />

        <GlanceGrid early>
          <GlanceCard icon={ReceiptText} title={w.included} hint={w.moneyHint(vouchers.length, expenseCount)} width="all">
            {vouchers.length ? <IncludedVouchers vouchers={vouchers} total={String(replenishment.total)} w={w.table} /> : <Nothing>{status === "rejected" ? w.includedReturned : w.includedNone}</Nothing>}
          </GlanceCard>
          <GlanceCard icon={History} title={w.timelineTitle} hint={w.timelineHint} width={categoryTotals.length ? "side" : "all"}>
            <ReplenishmentTimeline steps={timeline} label={w.timelineLabel} words={w.timelineState} />
            {replenishment.review_note && status !== "rejected" ? <p className="rounded-2xl bg-background p-3 text-[15px] whitespace-pre-wrap [overflow-wrap:anywhere]"><b className="font-semibold">{w.note}:</b> {replenishment.review_note}</p> : null}
          </GlanceCard>
          {categoryTotals.length ? (
            <GlanceCard icon={ChartBar} title={w.byCategory} hint={w.byCategoryHint} width="main">
              <AmountBars rows={categoryTotals.map((category) => ({ key: category.name, label: category.name, note: w.expenses(category.count), amount: Number(category.amount) }))} total={{ label: w.table.total, amount: Number(replenishment.total) }} />
            </GlanceCard>
          ) : null}
        </GlanceGrid>

        {markerEncoding ? (
          <EncodingReport title={w.markerTitle} kind="marker" info={markerEncoding} workbook={markerEncoding.workbook} worksheet={markerEncoding.worksheet} sheetUrl={markerEncoding.sheetUrl}>
            {markerEncoding.state === "attention" ? (user.role === "admin" || user.role === "accounting" ? <RolloverRetry id={id} /> : <p className="text-sm text-muted-foreground">{w.markerRetry}</p>) : null}
          </EncodingReport>
        ) : status === "approved" && keepsSheet ? (
          <Callout tone="info" title={w.markerSoon}>{w.markerSoonBody}</Callout>
        ) : null}

        {vouchers.length > 0 ? (
          <Fold icon={Info} title={w.coversTitle} hint={covers.total}>
            <div className="max-w-[70ch] space-y-2 text-[15px] leading-relaxed">
              <p>{covers.covers}</p>
              {covers.later ? <p>{covers.later}</p> : null}
              <p className="text-muted-foreground">{covers.note}</p>
            </div>
          </Fold>
        ) : null}
        {moneyTrail ? <Fold icon={Scale} title={w.fundMoney} hint={w.fundMoneyHint}><MoneyTrailPanel trail={moneyTrail} m={messages.dashboard.trail} /></Fold> : null}
      </div>

      <div className="hidden print:block">
        <ReplenishmentPrint
          requestNo={replenishment.request_no}
          fundName={fundName}
          createdAt={replenishment.created_at}
          status={status}
          total={String(replenishment.total)}
          vouchers={vouchers}
          categoryTotals={categoryTotals}
          requestedByName={requestedByName}
          reviewedByName={reviewedByName}
          reviewedAt={replenishment.reviewed_at}
          reviewNote={replenishment.review_note}
          approvedByName={stages.approver_id ? (profileNames.get(stages.approver_id) ?? "—") : null}
          approvedAt={stages.approver_approved_at}
          handover={
            stages.handed_over_on
              ? `${formatDate(stages.handed_over_on)} · ${formatPHP(stages.handed_over_amount ?? replenishment.total)}`
              : stages.paid_at
                ? formatDateTime(stages.paid_at)
                : "Not recorded"
          }
          scope={[scope.covers, scope.total, ...(scope.later ? [scope.later] : []), scope.note]}
        />
      </div>
    </>
  );
}

const STEP: Record<TimelineState, LineStep["state"]> = { done: "done", waiting: "now", stopped: "stopped", todo: "later" };

/** What to do now, for the person looking at it. */
function sayNow({ status, turn, w, amount, fund, preparer, blocked, note, marker }: {
  status: ReplenishmentStatus;
  turn: Turn;
  w: Messages["replenishments"]["now"];
  amount: string;
  fund: string;
  preparer: string;
  /** an approver who may not approve this one */
  blocked: boolean;
  note: string | null;
  marker: number | null;
}): { title: string; body?: ReactNode; bad?: boolean } {
  switch (status) {
    case "draft":
      return turn.submit ? { title: w.submit(amount), body: w.submitBody } : { title: w.waitSubmit, body: w.waitSubmitBody(preparer) };
    case "submitted":
      return turn.review ? { title: w.approve(amount, fund), body: w.reviewBody } : { title: w.waitAccounting, body: w.waitAccountingBody };
    case "accounting_approved":
      return turn.approve ? { title: w.approve(amount, fund), body: w.approveBody } : { title: w.waitApprover, body: blocked ? w.notYou : w.waitApproverBody };
    case "approved":
      return turn.handOver ? { title: w.handOver, body: w.handOverBody } : { title: w.waitHandOver, body: w.waitHandOverBody };
    case "rejected":
      return { title: w.rejected, bad: true, body: <>{note ? <span className="mb-1.5 block font-semibold [overflow-wrap:anywhere]">“{note}”</span> : null}{w.rejectedBody}{marker ? ` ${w.rejectedMarker(marker)}` : ""}</> };
    case "closed":
      return { title: w.closed, body: w.closedBody };
  }
}
