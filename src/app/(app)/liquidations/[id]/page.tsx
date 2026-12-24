import { RequestTrail } from "@/components/shared/request-trail";
import { loadRequestTrail } from "@/lib/request-trail-data";
import { LiquidationDeadline } from "@/components/liquidations/deadline-indicator";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { CustodianReceiptReview } from "@/components/liquidations/custodian-receipt-review";
import Link from "next/link";
import { Paperclip } from "lucide-react";
import { Callout } from "@/components/shared/callout";
import { FlowSteps, type FlowStep } from "@/components/shared/flow-steps";
import { EncodingReport } from "@/components/sheets/encoding-report";
import { liquidationEncoding } from "@/lib/sheets/encoding";
import { LiquidationStatusPill } from "@/components/shared/flow-status-pills";
import { SheetApprovalControl } from "@/components/sheets/approval-control";
import { sheetsAdmin } from "@/lib/sheets/database";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { LiquidationForm } from "@/components/liquidations/liquidation-form";
import { QuickLiquidation } from "@/components/liquidations/quick/quick-liquidation";
import { SwitchToQuick } from "@/components/liquidations/quick/switch-to-quick";
import { quickRead, type QuickRead } from "@/lib/quick-read";
import { LiquidationCorrection } from "@/components/admin/liquidation-correction";
import { LiquidationPrintSheet } from "@/components/liquidations/liquidation-print-sheet";
import { LiquidationPrintArea, LiquidationPrintButtons, LiquidationPrintProvider } from "@/components/liquidations/liquidation-print";
import { printPictures } from "@/lib/receipt-print";
import { LiquidationActions } from "@/components/liquidations/liquidation-actions";
import { WithdrawLiquidation } from "@/components/liquidations/withdraw-liquidation";
import { isGrokbotBook, targetForBook } from "@/lib/grokbot/targets";
import { createAdminClient } from "@/lib/supabase/admin";
import { departmentChoices } from "@/lib/departments";
import { prefillFromReads, type ReadResult, type ReadState } from "@/lib/receipt-prefill";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatPHP } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { LIQUIDATION_LABELS, liquidationDifference } from "@/lib/liquidation";
import type { Json } from "@/lib/database.types";
import { getMessages } from "@/i18n/server";

export default async function LiquidationDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ history?: string }> }) {
  const user = await requireUser("/liquidations");
  const msgs = await getMessages();
  const m = msgs.liquidation.detail;
  const statusLabel = (status: string) => msgs.common.liquidationStatus[status] ?? status;
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = await createClient();
  const { data: l, error } = await db.from("liquidations").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!l) notFound();
  const historyParam = (await searchParams).history ?? "1";
  const historyPage = /^\d+$/.test(historyParam) ? Math.max(1, Math.min(100000, Number(historyParam))) : 1;
  const [items, categories, context, settlements, revisions, editAccess] = await Promise.all([
    db.from("liquidation_items").select("*").eq("liquidation_id", id).order("position"),
    db.from("categories").select("id,name,is_active").order("name"),
    db.rpc("liquidation_context", { p_voucher_id: l.voucher_id }),
    db.from("cash_settlements").select("*").eq("liquidation_id", id).maybeSingle(),
    db.from("liquidation_revisions").select("*", { count: "exact" }).eq("liquidation_id", id).order("revision", { ascending: false }).range((historyPage - 1) * 10, historyPage * 10 - 1),
    db.rpc("can_edit_liquidation", { p_id: id }),
  ]);
  for (const result of [items, categories, context, settlements, revisions, editAccess]) if (result.error) throw new Error(result.error.message);
  const {data:sheetJob}=await sheetsAdmin().from("sheet_jobs").select("status,error,report,updated_at,preview_id").eq("liquidation_id",id).maybeSingle();
  const {data:sheetPreview}=sheetJob?await sheetsAdmin().from("sheet_previews").select("summary").eq("id",sheetJob.preview_id).single():{data:null};
  const sheetSummary=sheetPreview?.summary && typeof sheetPreview.summary === "object" && !Array.isArray(sheetPreview.summary)?sheetPreview.summary:null;
  const workflow = db as unknown as SupabaseClient<WorkflowDatabase>;
  const receiptRows = await workflow.from("liquidation_receipt_lines").select("*").eq("liquidation_id", id).order("position");
  if (receiptRows.error) throw new Error(receiptRows.error.message);
  // up to 5 more pictures per line, kept beside the main one
  const photoRows = await workflow.from("liquidation_item_photos").select("item_id,path,position").eq("liquidation_id", id).order("position");
  if (photoRows.error) throw new Error(photoRows.error.message);
  const extraByItem = new Map<string, string[]>();
  for (const photo of photoRows.data ?? []) extraByItem.set(photo.item_id, [...(extraByItem.get(photo.item_id) ?? []), photo.path]);
  const flow = l as typeof l & {flow_version:number;receipt_review_revision:number;receipt_reviewed_by:string|null};
  // A custodian may have filed this for the employee. That person can fill it in but never review it.
  const filing = l as typeof l & { filed_by: string | null; filed_by_name: string | null };
  const filedForOwner = Boolean(filing.filed_by) && filing.filed_by !== l.owner_id;
  const isFiler = filedForOwner && user.id === filing.filed_by;
  const encoding = await liquidationEncoding(id);
  const rows = items.data ?? [];
  const cats = categories.data ?? [];
  const voucher = context.data?.[0];
  if (!voucher) notFound();
  const difference = liquidationDifference(String(l.amount_received), String(l.total_spent));
  const settlement = settlements.data;
  // A custodian may review her own liquidation only where the fund allows it (every such step is audited).
  const selfApproval = user.id === l.owner_id && user.role === "custodian"
    ? Boolean((await workflow.rpc("self_approval_allowed", { p_fund: l.fund_id, p_user: l.owner_id })).data)
    : false;
  // The fund's assigned approver can review a custodian's own liquidation too (the database enforces it).
  const approverGateway = user.role === "approver"
    ? Boolean((await workflow.rpc("approver_reviews_owner", { p_fund: l.fund_id, p_owner: l.owner_id })).data)
    : false;
  // A custodian of the fund who filed it for the employee may review it herself (it is recorded); an administrator may not.
  const filerBlocked = isFiler && user.role !== "custodian";
  const canReview = l.status === "submitted" && !filerBlocked && ((((user.id !== l.owner_id || selfApproval) && ["admin", "custodian"].includes(user.role))) || approverGateway);
  // The person who filed it may take it back until the custodian starts on it; the database says when that stops.
  const mayWithdraw = l.status === "submitted" && (user.id === l.owner_id || isFiler);
  const withdrawBlocked = mayWithdraw ? (await workflow.rpc("liquidation_withdraw_blocker", { p_id: id })).data ?? null : null;
  const withdrawal = l as typeof l & { withdrawn_at: string | null; withdraw_note: string | null };
  // A database-only fund has no sheet: approval needs no sheet update, and there is no company column.
  const fundLedger = await workflow.from("funds").select("sheet_ledger").eq("id", l.fund_id).maybeSingle();
  if (fundLedger.error) throw new Error(fundLedger.error.message);
  const databaseOnly = fundLedger.data?.sheet_ledger === false;
  // A requester files the same department each time: start from the last one they used, and offer the departments
  // already in use (theirs first) to choose from.
  const departmentRows = editAccess.data
    ? (await createAdminClient().from("liquidations").select("department, owner_id").neq("department", "").order("updated_at", { ascending: false }).limit(2000)).data ?? []
    : [];
  const lastDepartment = departmentRows.find(row => row.owner_id === l.owner_id)?.department ?? "";
  const departments = departmentChoices(departmentRows, l.owner_id);
  // Sheets with a COMPANY column (DRYVE) ask the custodian to pick it for each expense.
  const fundBook = canReview && flow.flow_version === 2 && !databaseOnly
    ? await createAdminClient().from("sheet_workbooks").select("id").eq("fund_id", l.fund_id).eq("enabled", true).limit(1).maybeSingle()
    : { data: null };
  const companies = fundBook.data && isGrokbotBook(fundBook.data.id) ? [...targetForBook(fundBook.data.id).layout.companies] : [];
  const tagOptions = canReview && flow.flow_version === 2
    ? await workflow.rpc("list_custodian_tags", { p_fund: l.fund_id })
    : { data: [] };

  // Spending at the approval limit, or above the per-transaction limit, needs an approver (anyone but the employee being paid) before the payment.
  const needsApproval = difference.kind === "reimbursement" && (l.total_spent >= voucher.approval_threshold || l.total_spent > voucher.per_txn_limit);
  const waitingApproval = needsApproval && !l.reimbursement_approved_by;
  const canSettle = l.status === "approved" && difference.kind !== "none" && !settlement && ((((user.id !== l.owner_id || selfApproval) && ["admin", "custodian"].includes(user.role))) || approverGateway) && !waitingApproval && (difference.kind === "return" || voucher.voucher_status !== "rejected");
  const canApproveReimbursement = l.status === "approved" && waitingApproval && !settlement && user.id !== l.owner_id && ["admin", "approver"].includes(user.role);
  const paths = new Set([...rows, ...(receiptRows.data ?? [])].map(item => item.receipt_path).filter((path): path is string => Boolean(path)));
  for (const photo of photoRows.data ?? []) paths.add(photo.path);
  for (const r of revisions.data ?? []) for (const line of snapshotItems(r.payload)) if (line.receipt_path) paths.add(line.receipt_path);
  // Quick Liquidation opens with what the reader already found in each photo (only the fields the requester fills in)
  const quickMode = Boolean(editAccess.data) && l.entry_mode === "quick";
  const quickReads: Record<string, { read: QuickRead | null; failed: boolean }> = {};
  if (quickMode) {
    const { data: readRows } = await (createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>).from("receipt_reads").select("item_id,status,result").eq("liquidation_id", id);
    for (const row of readRows ?? []) quickReads[row.item_id] = { read: row.status === "done" ? quickRead(row.result) : null, failed: row.status === "failed" };
  }
  const urls = new Map<string, string>();
  await Promise.all([...paths].map(async path => { const { data, error: linkError } = await db.storage.from("liquidation-receipts").createSignedUrl(path, 600); if (!linkError && data) urls.set(path, data.signedUrl); }));
  // The review opens with what the background reader found in each photo (supplier, TIN, tag), and a supplier's
  // TIN and tag as a custodian confirmed them before. Only for a review nobody has saved yet.
  const reviewLines = canReview && flow.flow_version === 2
    ? (receiptRows.data?.length
      ? receiptRows.data.map(row => ({ ...row, amount: String(row.amount), receipt_path: row.receipt_path ?? "", company: row.company || companies[0] || "" }))
      : rows.map(item => ({ id: item.id, particulars: item.particulars, amount: String(item.amount), supplier: "", tin: "", tag: "", expense_date: l.filing_date, plate: (item.sheet_details as Record<string, string> | null)?.plate ?? "", receipt_number: "", company: companies[0] ?? "", receipt_path: item.receipt_path ?? "", physical_checked: false })))
    : [];
  let prefilled: ReturnType<typeof prefillFromReads> = { lines: reviewLines, notes: {} };
  if (reviewLines.length && !receiptRows.data?.length) {
    const admin = createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;
    const [reads, memory] = await Promise.all([
      admin.from("receipt_reads").select("receipt_path, status, result").eq("liquidation_id", id),
      admin.rpc("supplier_memory", { p_fund: l.fund_id }),
    ]);
    const states = new Map<string, ReadState>((reads.data ?? []).map(read => [read.receipt_path, { status: read.status, result: read.result as ReadResult | null }]));
    prefilled = prefillFromReads(reviewLines, states, memory.data ?? [], tagOptions.data ?? []);
  }
  // every picture of a receipt (the main one first), for the photo shown beside the review fields
  const picturesByPath: Record<string, string[]> = {};
  for (const item of rows) {
    if (!item.receipt_path) continue;
    picturesByPath[item.receipt_path] = [item.receipt_path, ...(extraByItem.get(item.id) ?? [])]
      .filter(path => /\.(jpe?g|png|webp|gif)$/i.test(path))
      .map(path => urls.get(path)).filter((url): url is string => Boolean(url));
  }
  const nameByCategory = new Map(cats.map(cat => [cat.id, cat.name]));
  const isOwner = user.id === l.owner_id;
  const settled = Boolean(settlement) || (l.status === "approved" && difference.kind === "none");
  const steps: FlowStep[] = [
    { label: m.stepReleased, state: "done" },
    { label: m.stepFiled, state: l.status === "draft" ? "current" : "done", hint: l.status === "draft" ? m.stepNotSubmitted : undefined },
    { label: m.stepReview, state: l.status === "submitted" ? "current" : l.status === "flagged" ? "stopped" : l.status === "approved" ? "done" : "todo", hint: l.status === "flagged" ? m.stepNeedsCorrection : undefined },
    { label: m.stepSettled, state: settled ? "done" : l.status === "approved" ? "current" : "todo", hint: difference.kind === "none" ? m.stepNothingToSettle : undefined },
  ];
  const nextStep = () => {
    if (l.status === "flagged") return <Callout tone="danger" title={isOwner ? m.flaggedOwner : m.flaggedOther}>{l.review_note ? m.note(l.review_note) : m.fixAndResubmit}</Callout>;
    if (l.status === "draft" && withdrawal.withdrawn_at) return <Callout tone="info" title={isOwner || isFiler ? m.withdrawnMine : m.withdrawnOther}>{withdrawal.withdraw_note ? m.reason(withdrawal.withdraw_note) : null}{isOwner || isFiler ? m.fixAndResubmit : m.reviewAgainAfterSubmit}</Callout>;
    if (l.status === "draft" && isFiler) return <Callout tone="info" title={m.fillingFor(l.employee_name)}>{m.fillingForBody(l.employee_name.split(/\s+/)[0])} {filerBlocked ? m.fillerBlocked : m.fillerMayReview}</Callout>;
    if (l.status === "draft" && filedForOwner) return <Callout tone="info" title={isOwner ? m.filledForYou(filing.filed_by_name) : m.filledForOther}>{isOwner ? m.filledForYouBody : m.reviewAfterSubmitted}</Callout>;
    // Quick has its own steps; the plain "draft" note would only push them down
    if (l.status === "draft" && quickMode) return null;
    if (l.status === "draft") return <Callout tone="info" title={isOwner ? m.draftMine : m.draftOther}>{isOwner ? m.draftMineBody : m.draftOtherBody}</Callout>;
    if (l.status === "submitted") return canReview ? <Callout tone="warning" title={m.needsReview}>{m.needsReviewBody(databaseOnly)}</Callout> : <Callout tone="info" title={m.waitingReview}>{filerBlocked ? m.waitingReviewFiler : m.waitingReviewBody}</Callout>;
    if (settled) return <Callout tone="success" title={difference.kind === "none" ? m.fullyReconciled : m.settled}>{difference.kind === "none" ? m.fullyReconciledBody : m.settledBody}</Callout>;
    if (canApproveReimbursement) return <Callout tone="warning" title={m.reimbursementNeedsYou}>{m.reimbursementNeedsYouBody}</Callout>;
    if (canSettle) return <Callout tone="warning" title={difference.kind === "return" ? m.nextReturn : m.nextReimburse}>{m.nextSettleBody}</Callout>;
    if (waitingApproval) return <Callout tone="warning" title={m.waitingApprover}>{m.waitingApproverBody}</Callout>;
    return <Callout tone="info" title={difference.kind === "return" ? m.waitingReturn : m.waitingReimburse}>{m.waitingSettleBody}</Callout>;
  };
  const printLines = rows.map(item => ({
    position: item.position, particulars: item.particulars, amount: Number(item.amount),
    receipt: item.receipt_path ? `Attached${(extraByItem.get(item.id) ?? []).length ? ` (+${(extraByItem.get(item.id) ?? []).length} more)` : ""}` : item.no_receipt_reason ? `None: ${item.no_receipt_reason}` : "None",
  }));
  const trail = await loadRequestTrail(db, { key: "liquidation", id }, msgs.common.trail);
  return <LiquidationPrintProvider pcv={l.pcv_number} name={l.employee_name} pictures={printPictures(rows, extraByItem, receiptRows.data ?? [])}><div className="space-y-6">
    <LiquidationPrintArea><LiquidationPrintSheet
      pcv={l.pcv_number} fund={l.fund_name} statusLabel={LIQUIDATION_LABELS[l.status]} name={l.employee_name}
      department={l.department} filingDate={l.filing_date} advance={Number(l.amount_received)} spent={Number(l.total_spent)}
      settlementLabel={difference.kind === "return" ? "Cash to return" : difference.kind === "reimbursement" ? "Owed to employee" : "Difference"}
      settlementAmount={difference.kind === "none" ? "Balanced" : formatPHP(difference.amount)}
      lines={printLines} unspentReason={l.unspent_reason}
      filedBy={filedForOwner ? filing.filed_by_name : null}
      reviewedLine={l.reviewed_at ? `${l.reviewer_name}, ${formatDateTime(l.reviewed_at)}${l.review_note ? `. Note: ${l.review_note}` : ""}` : null}
      settlementNote={settlement ? `${settlement.kind === "return" ? "Cash received back" : "Reimbursement paid"}: ${formatPHP(settlement.amount)} (${formatDateTime(settlement.created_at)})` : null}
    /></LiquidationPrintArea>
    <div className="space-y-6 print:hidden">
    <RequestTrail steps={trail} />
    <div className="print:hidden"><PageHeader title={m.title} description={`${l.pcv_number} · ${l.fund_name}`} actions={<>{quickMode ? null : <><LiquidationPrintButtons /><CsvExportButton filename={`${l.pcv_number}-liquidation.csv`} header={["PCV", "Name", "Department", "Filing date", "Particulars", "Category", "Amount", "Receipt attached", "Missing receipt reason", "Advance", "Total spent", "Return amount", "Reimbursement amount", "Status"]} rows={rows.length ? rows.map(item => [l.pcv_number, l.employee_name, l.department, l.filing_date, item.particulars, flow.flow_version === 2 ? "" : nameByCategory.get(item.category_id) ?? "", item.amount, item.receipt_path ? "Yes" : "No", item.no_receipt_reason ?? "", l.amount_received, l.total_spent, difference.kind === "return" ? difference.amount : "0", difference.kind === "reimbursement" ? difference.amount : "0", LIQUIDATION_LABELS[l.status]]) : [[l.pcv_number, l.employee_name, l.department, l.filing_date, l.unspent_reason ?? "No expenses", "", 0, "No", "", l.amount_received, l.total_spent, difference.amount, "0", LIQUIDATION_LABELS[l.status]]]} /></>}<Link className="tap-link text-sm underline" href="/liquidations">{m.allLiquidations}</Link></>} /></div>
    {filedForOwner && l.status !== "draft" ? <Callout tone="info" title={m.filedByFor(filing.filed_by_name, l.employee_name)}>{isOwner ? m.filedForYouBody : m.filedForOtherBody}</Callout> : null}
    {nextStep()}
    {mayWithdraw ? <WithdrawLiquidation id={id} blocked={withdrawBlocked} /> : null}
    <LiquidationActions canPrepareApproval={flow.flow_version!==2} id={id} canReview={canReview} canSettle={canSettle} canApproveReimbursement={canApproveReimbursement} amount={difference.amount} kind={difference.kind} />
    {quickMode ? null : <FlowSteps label={m.progress} steps={steps} />}
    {user.role === "admin" && l.status !== "draft" ? <LiquidationCorrection id={id} pcv={l.pcv_number} status={LIQUIDATION_LABELS[l.status]} /> : null}
    {/* While the form below is open for filling in, this read-only report would repeat it (and show the advance as
        "spent"), so it waits until the liquidation is submitted. */}
    <section className={`space-y-5 rounded-xl border bg-card p-4 sm:p-6 print:border-black print:bg-white print:text-black${editAccess.data ? " hidden" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="hidden text-xl font-semibold print:block">Liquidation / Reimbursement Form</h1>
          <h2 className="text-xl font-semibold print:hidden">{m.expenseReport}</h2>
          <p className="font-mono text-sm text-muted-foreground print:text-black">{l.pcv_number} · {l.fund_name}</p>
        </div>
        <LiquidationStatusPill status={l.status} className="print:border print:border-black print:bg-white print:text-black" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label={m.cashReceived} value={formatPHP(l.amount_received)} />
        <Tile label={m.actuallySpent} value={formatPHP(l.total_spent)} />
        <Tile
          label={difference.kind === "return" ? m.cashToReturn : difference.kind === "reimbursement" ? m.owedToEmployee : m.difference}
          value={difference.kind === "none" ? m.balanced : formatPHP(difference.amount)}
          tone={difference.kind === "return" ? "warning" : difference.kind === "reimbursement" ? "info" : "success"}
        />
      </div>
      <LiquidationDeadline releasedAt={voucher.released_at} status={l.status}/>
      <div className="grid gap-4 sm:grid-cols-3"><Field label={m.name} value={l.employee_name} /><Field label={m.department} value={l.department || m.notEntered} /><Field label={m.filingDate} value={formatDate(l.filing_date)} /></div>
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">{m.expenses(rows.length)}</h3>
        {rows.length === 0 ? <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{m.noExpenses} {l.unspent_reason ? "" : m.advanceNotSpent}</p> : null}
        {rows.map(item => (
          <div key={item.id} className="break-inside-avoid space-y-2 rounded-lg border p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 font-medium"><span className="text-muted-foreground">{item.position}.</span> {item.particulars}</p>
              <span className="font-semibold whitespace-nowrap tabular-nums">{formatPHP(item.amount)}</span>
            </div>
            {flow.flow_version!==2 ? <p className="text-sm text-muted-foreground print:text-black">{nameByCategory.get(item.category_id) ?? "—"}</p> : null}
            {item.receipt_path ? (
              urls.has(item.receipt_path)
                ? <a href={urls.get(item.receipt_path)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800 underline underline-offset-4"><Paperclip className="size-4" aria-hidden />{m.viewReceipt}</a>
                : <p className="text-sm font-medium text-destructive">{m.receiptUnavailable}</p>
            ) : (
              <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900 print:bg-white print:text-black"><span className="font-semibold">{m.noReceipt}</span> {item.no_receipt_reason || m.noAttachment}</p>
            )}
            {(extraByItem.get(item.id) ?? []).length ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {(extraByItem.get(item.id) ?? []).map((path, index) => urls.has(path)
                  ? <a key={path} href={urls.get(path)} target="_blank" rel="noreferrer" className="tap-link inline-flex items-center gap-1.5 font-medium text-emerald-800 underline underline-offset-4"><Paperclip className="size-4" aria-hidden />{m.picture(index + 2)}</a>
                  : <span key={path} className="font-medium text-destructive">{m.pictureUnavailable(index + 2)}</span>)}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {l.unspent_reason ? <Field label={m.whyNotSpent} value={l.unspent_reason} /> : null}
      {l.reviewed_at ? <div className="space-y-2 border-t pt-3"><Field label={m.custodianReview} value={`${l.reviewer_name} · ${formatDateTime(l.reviewed_at)}${l.reviewed_by === l.owner_id ? m.selfApproved : ""}`} />{l.review_note ? <Field label={m.reviewNote} value={l.review_note} /> : null}</div> : null}
      {l.status === "approved" ? (
        <div id="settlement" className="scroll-mt-20 space-y-2 border-t pt-3">
          <h3 className="font-semibold">{m.cashSettlement}</h3>
          {settlement ? (
            <>
              <p>{settlement.kind === "return" ? m.cashReceivedBack : m.reimbursementPaid}: <strong>{formatPHP(settlement.amount)}</strong></p>
              <p className="text-sm text-muted-foreground">{m.recordedBy(settlement.recorder_name, formatDateTime(settlement.created_at))}</p>
              {settlement.note ? <p>{settlement.note}</p> : null}
            </>
          ) : (
            <p>{difference.kind === "none" ? m.noTransferNeeded : m.pendingSettlement(difference.kind === "return")}</p>
          )}
          {voucher.voucher_status === "rejected" ? <p className="text-sm font-medium text-destructive">{m.voucherFlagged}</p> : null}
          {waitingApproval ? <p className="text-sm font-medium text-amber-800">{m.approverMustApprove(l.total_spent > voucher.per_txn_limit ? formatPHP(voucher.per_txn_limit) : null)}</p> : null}
          {l.reimbursement_approved_at ? <p className="text-sm">{m.additionalApproved(formatDateTime(l.reimbursement_approved_at))}</p> : null}
        </div>
      ) : null}
    </section>
    {editAccess.data && quickMode ? <QuickLiquidation key={`${l.id}:${l.status}:${flow.receipt_review_revision}`} departments={departments} received={Number(l.amount_received).toFixed(2)} reads={quickReads} photoUrls={Object.fromEntries(urls)} initial={{ id: l.id, department: l.department || lastDepartment, filing_date: l.filing_date, unspent_reason: l.unspent_reason ?? "", items: (l.department || flow.receipt_review_revision > 0) ? rows.map(item => ({ id: item.id, sheet_details: { plate: (item.sheet_details as Record<string, string> | null)?.plate ?? "", expense_date: (item.sheet_details as Record<string, string> | null)?.expense_date ?? "" }, particulars: item.particulars, amount: Number(item.amount).toFixed(2), category_id: item.category_id, receipt_path: item.receipt_path ?? "", extra_photos: extraByItem.get(item.id) ?? [], no_receipt_reason: item.no_receipt_reason ?? "" })) : [] }} /> : null}
    {editAccess.data && !quickMode ? <><SwitchToQuick id={l.id} /><LiquidationForm departments={departments} key={`${l.id}:${l.status}:${flow.receipt_review_revision}`} received={Number(l.amount_received).toFixed(2)} initial={{ id: l.id, department: l.department || lastDepartment, filing_date: l.filing_date, unspent_reason: l.unspent_reason ?? "", items: rows.map(item => ({ id: item.id, sheet_details: {plate:(item.sheet_details as Record<string,string>|null)?.plate??''}, particulars: item.particulars, amount: (l.department || flow.receipt_review_revision > 0) ? Number(item.amount).toFixed(2) : "", category_id: item.category_id, receipt_path: item.receipt_path ?? "", extra_photos: extraByItem.get(item.id) ?? [], no_receipt_reason: item.no_receipt_reason ?? "" })) }} /></> : null}
    {sheetJob && encoding ? (
      <EncodingReport
        title="Google Sheets"
        kind="liquidation"
        info={encoding}
        workbook={typeof sheetSummary?.workbook === "string" ? sheetSummary.workbook : undefined}
        worksheet={typeof sheetSummary?.worksheet === "string" ? sheetSummary.worksheet : undefined}
        sheetUrl={typeof sheetSummary?.url === "string" ? sheetSummary.url : undefined}
        entries={Array.isArray(sheetSummary?.expenses) ? (sheetSummary.expenses as { particulars?: unknown; amount?: unknown; category?: unknown }[]).map(item => ({ particulars: String(item.particulars ?? ""), amount: Number(item.amount ?? 0), category: String(item.category ?? "") })) : undefined}
      >
        {sheetJob.status !== "synced" && ["custodian", "admin"].includes(user.role) ? <SheetApprovalControl id={id} retry /> : null}
      </EncodingReport>
    ) : null}
    {canReview && flow.flow_version===2 ? <CustodianReceiptReview key={`${id}:${flow.receipt_review_revision}`} id={id} revision={flow.receipt_review_revision} total={Number(l.total_spent)} advance={Number(l.amount_received)} filingDate={l.filing_date} tags={tagOptions.data??[]} urls={Object.fromEntries(urls)} aiReady={Boolean(process.env.GROQ_API_KEY)} reviewSaved={flow.receipt_reviewed_by===user.id} reviewedByOther={Boolean(flow.receipt_reviewed_by)&&flow.receipt_reviewed_by!==user.id} requested={rows.map(item=>({particulars:item.particulars,amount:String(item.amount)}))} companies={companies} databaseOnly={databaseOnly}
      initial={prefilled.lines} readNotes={prefilled.notes} pictures={picturesByPath} /> : null}
    {receiptRows.data?.length ? <section className="space-y-3 rounded-xl border p-4"><h2 className="font-semibold">{m.receiptEntries}</h2>{receiptRows.data.map(row=><div key={row.id} className="space-y-1 border-t pt-3 text-sm"><p>{row.supplier} · {row.tag} · {formatDate(row.expense_date)}</p><p>{row.particulars} · {formatPHP(row.amount)}</p><p>{m.tin} {row.tin} · {m.plate} {row.plate||'—'} · {m.receipt} {row.receipt_number||'—'}</p><p className="text-muted-foreground">{row.receipt_path ? m.receiptVerified : m.reviewedWithoutReceipt}</p></div>)}</section>:null}
    <section className="space-y-3 print:hidden"><h2 className="font-semibold">{m.history}</h2><p className="text-sm text-muted-foreground">{m.historyBody(historyPage)}</p>{(revisions.data ?? []).map(r => <details key={r.id} className="rounded-lg border p-3"><summary className="cursor-pointer text-sm">{m.submission(r.revision)} · {statusLabel(r.status)} · {formatDateTime(r.created_at)}</summary><div className="mt-3 space-y-3">{r.review_note ? <p>{r.review_note}</p> : null}{snapshotItems(r.payload).map((item, index) => <div key={index}><p>{item.particulars} · {formatPHP(item.amount)}</p>{item.receipt_path ? (urls.has(item.receipt_path) ? <a href={urls.get(item.receipt_path)} target="_blank" rel="noreferrer" className="tap-link text-sm underline">{m.submittedReceipt}</a> : <p className="text-sm text-destructive">{m.submittedReceiptUnavailable}</p>) : <p className="text-sm">{m.noReceiptReason(item.no_receipt_reason)}</p>}</div>)}</div></details>)}<div className="flex justify-between">{historyPage > 1 ? <Link className="tap-link underline" href={`?history=${historyPage - 1}`}>{m.previousSubmissions}</Link> : <span />}{historyPage * 10 < (revisions.count ?? 0) ? <Link className="tap-link underline" href={`?history=${historyPage + 1}`}>{m.olderSubmissions}</Link> : null}</div></section>
    </div>
  </div></LiquidationPrintProvider>;
}
function Tile({ label, value, tone }: { label: string; value: string; tone?: "warning" | "info" | "success" }) {
  const box = tone === "warning" ? "bg-amber-50 text-amber-950" : tone === "info" ? "bg-sky-50 text-sky-950" : tone === "success" ? "bg-emerald-50 text-emerald-950" : "bg-muted/60";
  return <div className={`rounded-lg p-4 print:border print:border-black print:bg-white print:text-black ${box}`}><p className="text-[13px] font-medium opacity-80">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>;
}
function Field({ label, value }: { label: string; value: string }) { return <div className="min-w-0"><p className="text-[13px] font-medium text-muted-foreground print:text-black">{label}</p><p className="mt-1 whitespace-pre-wrap break-words font-medium">{value}</p></div>; }
function snapshotItems(payload: Json) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.items)) return [];
  return payload.items.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.particulars !== "string" || typeof item.amount !== "number") return [];
    return [{ particulars: item.particulars, amount: item.amount, receipt_path: typeof item.receipt_path === "string" ? item.receipt_path : "", no_receipt_reason: typeof item.no_receipt_reason === "string" ? item.no_receipt_reason : "" }];
  });
}
