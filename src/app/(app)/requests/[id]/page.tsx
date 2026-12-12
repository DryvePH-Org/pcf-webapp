import { RequestTrail } from "@/components/shared/request-trail";
import { loadRequestTrail } from "@/lib/request-trail-data";
import { VoucherLiquidationPanel } from "@/components/liquidations/voucher-liquidation-panel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/layout/print-button";
import { RequestActions } from "@/components/requests/request-actions";
import { RequestAmountCorrection } from "@/components/admin/request-amount-correction";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { Callout } from "@/components/shared/callout";
import { FlowSteps, type FlowStep } from "@/components/shared/flow-steps";
import { RequestStatusPill } from "@/components/shared/flow-status-pills";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/dates";
import { LIQUIDATION_LABELS } from "@/lib/liquidation";
import { shortRef } from "@/lib/refs";
import { formatPHP } from "@/lib/money";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { canAccessRoute, canPerform } from "@/lib/permissions";
import { requestStatusLabel } from "@/lib/request-status";
import { createAdminClient } from "@/lib/supabase/admin";

const liquidationLabel = (status: string) => LIQUIDATION_LABELS[status] ?? status;

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("/requests");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const wf = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  const { data: request, error } = await wf.from("budget_requests").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!request) notFound();
  // A request a person made by voice message on Telegram says so (what they said is kept with it).
  const fromTelegram = ((await (createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>).from("telegram_drafts").select("id", { count: "exact", head: true }).eq("request_id", id)).count ?? 0) > 0;
  const [{ data: vouchers, error: voucherError }, { data: funds, error: fundError }] = await Promise.all([
    supabase.rpc("request_voucher_summary", { p_request_id: id }),
    supabase.rpc("list_request_funds"),
  ]);
  if (voucherError) throw new Error(voucherError.message);
  if (fundError) throw new Error(fundError.message);
  const fund = funds.find(f => f.id === request.fund_id);
  const { data: assignments, error: assignmentError } = user.role === "custodian"
    ? await supabase.from("fund_custodians").select("fund_id").eq("fund_id", request.fund_id).eq("custodian_id", user.id)
    : { data: [], error: null };
  if (assignmentError) throw new Error(assignmentError.message);
  // A custodian's own request goes to the fund's assigned approver, not to another custodian.
  const [selfResult, gatedResult, approverResult, routesResult, preparesResult] = await Promise.all([
    request.requester_id === user.id && user.role === "custodian"
      ? wf.rpc("self_approval_allowed", { p_fund: request.fund_id, p_user: user.id })
      : { data: false, error: null },
    wf.rpc("request_needs_fund_approver", { p_fund: request.fund_id, p_requester: request.requester_id }),
    // The fund's assigned approver can review a custodian's own request whether or not the fund also allows self-approval.
    user.role === "approver" ? wf.rpc("approver_reviews_owner", { p_fund: request.fund_id, p_owner: request.requester_id }) : { data: false, error: null },
    wf.rpc("list_fund_review_routes"),
    // An approver prepares the voucher only for a custodian's own request; anyone else's goes to a custodian.
    user.role === "approver" ? wf.rpc("approver_prepares_owner", { p_fund: request.fund_id, p_owner: request.requester_id }) : { data: false, error: null },
  ]);
  if (gatedResult.error) throw new Error(gatedResult.error.message);
  if (approverResult.error) throw new Error(approverResult.error.message);
  if (preparesResult.error) throw new Error(preparesResult.error.message);
  const gated = Boolean(gatedResult.data);
  // A request that reaches the fund's approval limit waits for an independent approver after the custodian.
  const isFundApprover = user.role === "approver" ? Boolean((await wf.rpc("approver_acts_in", { p_fund: request.fund_id })).data) : false;
  const canApproverReview = request.status === "awaiting_approver"
    && (user.role === "admin" || (user.role === "approver" && isFundApprover))
    && ![request.requester_id, request.reviewed_by].includes(user.id);
  const hasApproverStep = request.status === "awaiting_approver" || Boolean(request.approver_id);
  // Where the fund allows it, a custodian approves her own request (and every step is audited).
  const selfApproval = Boolean(selfResult.data);
  const approverNames = (routesResult.data ?? []).find(route => route.fund_id === request.fund_id)?.approver_names ?? [];
  const reviewerNames = gated ? approverNames : fund?.custodian_names ?? [];
  const canManage =
    canPerform(user.role, "request.review") &&
    (request.requester_id !== user.id || selfApproval) &&
    (user.role === "admin" ||
      (user.role === "custodian" && Boolean(assignments?.length) && !gated) ||
      (user.role === "approver" && Boolean(approverResult.data)));
  // an approved request (an approver cleared it, or it was approved before the one-tap release) waits for its cash
  const canPrepare = canManage && request.status === "approved" && (user.role !== "approver" || Boolean(preparesResult.data));
  // the funds the custodian can move the request to, with the most each releases without the approver
  const { data: fundLimits } = canManage && request.status === "submitted"
    ? await supabase.from("funds").select("id, name, per_txn_limit, is_active").order("name")
    : { data: [] as { id: string; name: string; per_txn_limit: number; is_active: boolean }[] };
  const editableFunds = (fundLimits ?? [])
    .filter(f => f.is_active || f.id === request.fund_id)
    .map(f => ({ id: f.id, name: f.name, perTxnLimit: Number(f.per_txn_limit) }));
  const voucher = vouchers[0];
  const { data: liquidation } = voucher
    ? await supabase.from("liquidations").select("id, status").eq("voucher_id", voucher.id).maybeSingle()
    : { data: null };
  const isOwner = request.requester_id === user.id;
  const released = Boolean(voucher?.released_at);

  const steps: FlowStep[] = [
    { label: "Requested", state: "done", hint: formatDate(request.created_at) },
    {
      label: gated ? "Approver review" : "Custodian review",
      state: request.status === "submitted" ? "current" : (request.status === "rejected" && !request.approver_id) || request.status === "cancelled" ? "stopped" : "done",
      hint: request.status === "rejected" && !request.approver_id ? "Rejected" : request.status === "cancelled" ? "Cancelled" : request.status === "submitted" ? "Waiting" : "Approved",
    },
    ...(hasApproverStep ? [{
      label: "Approver approval",
      state: (request.status === "awaiting_approver" ? "current" : request.status === "rejected" ? "stopped" : request.status === "cancelled" ? "stopped" : "done") as FlowStep["state"],
      hint: request.status === "awaiting_approver" ? "Waiting" : request.status === "rejected" ? "Rejected" : request.approver_name ?? undefined,
    }] : []),
    {
      label: "Voucher",
      state: request.status === "voucher_created" ? "done" : request.status === "approved" ? "current" : "todo",
    },
    {
      label: "Cash released",
      state: released ? "done" : voucher ? "current" : "todo",
    },
    {
      label: "Liquidation",
      state: liquidation?.status === "approved" ? "done" : released ? "current" : "todo",
      hint: liquidation ? liquidationLabel(liquidation.status) : undefined,
    },
  ];

  const trail = await loadRequestTrail(supabase, { key: "request", id });
  return (
    <div className="space-y-6 print:space-y-4">
      <RequestTrail steps={trail} />
      <div className="print:hidden">
        <PageHeader
          title={`Budget request ${shortRef(request.request_no)}`}
          description={`${request.requester_name} · ${request.fund_name}${fromTelegram ? " · sent by Telegram" : ""}`}
          actions={
            <>
              <PrintButton />
              <CsvExportButton filename={`${request.request_no}.csv`} header={["Request", "Name", "Fund", "Budget", "Purpose", "Status", "Review note"]} rows={[[request.request_no, request.requester_name, request.fund_name, request.amount, request.purpose, requestStatusLabel(request.status), request.review_note ?? ""]]} />
              <Button variant="outline" nativeButton={false} render={<Link href="/requests" />}>All requests</Button>
            </>
          }
        />
      </div>

      {nextStep(request.status, { canManage, canApproverReview, reviewerName: request.reviewer_name, isOwner, gated, approverNames, released, reviewNote: request.review_note, liquidation: liquidation?.status ?? null })}

      {voucher ? <VoucherLiquidationPanel top voucherId={voucher.id} userId={user.id} /> : null}

      <FlowSteps steps={steps} label="Request progress" />

      <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6 print:rounded-none print:border-black print:bg-white print:text-black">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Budget request</h2>
            <p className="font-mono text-sm text-muted-foreground print:text-black" title={request.request_no}>{request.request_no}</p>
          </div>
          <RequestStatusPill status={request.status} className="print:border print:border-black print:bg-white print:text-black" />
        </div>
        <div className="rounded-lg bg-muted/60 p-4">
          <p className="text-xs font-medium text-muted-foreground print:text-black">Budget requested</p>
          <p className="text-3xl font-semibold tabular-nums">{formatPHP(request.amount)}</p>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" value={request.requester_name} />
          <Field label="Fund" value={request.fund_name} />
          <Field label={gated ? "Reviewed by the fund approver" : "Custodians who can review"} value={reviewerNames.join(", ") || "No active reviewer available"} />
          <Field label="Submitted" value={formatDateTime(request.created_at)} />
        </dl>
        <Field label="Purpose of the budget" value={request.purpose} />
        {request.edited_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label={request.reviewed_at && request.edited_at > request.reviewed_at ? "Corrected by an administrator" : "Changed before approval"} value={`Was ${formatPHP(request.original_amount ?? request.amount)} · ${request.original_purpose ?? request.purpose}${request.original_fund_name && request.original_fund_name !== request.fund_name ? ` · ${request.original_fund_name}` : ""}`} />
            <Field label="Changed on" value={formatDateTime(request.edited_at)} />
            {request.edit_note ? <div className="sm:col-span-2"><Field label="Why it was changed" value={request.edit_note} /></div> : null}
          </div>
        ) : null}
        {request.reviewed_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label="Reviewed by" value={`${request.reviewer_name ?? "—"}${request.reviewed_by === request.requester_id ? " · self-approved (recorded in the audit log)" : ""}`} />
            <Field label="Reviewed on" value={formatDateTime(request.reviewed_at)} />
            {request.review_note ? <div className="sm:col-span-2"><Field label="Review note" value={request.review_note} /></div> : null}
          </div>
        ) : null}
        {request.approver_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label="Approved by the approver" value={request.approver_name ?? "—"} />
            <Field label="Approver decided on" value={formatDateTime(request.approver_at)} />
            {request.approver_note ? <div className="sm:col-span-2"><Field label="Approver note" value={request.approver_note} /></div> : null}
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground print:text-black">The custodian approves and releases the cash in one step. A request above the fund&apos;s limit for one release needs the approver first. The approver reviews every advance at the end.</p>
      </section>

      {voucher ? (
        <section className="space-y-3 rounded-xl border p-4 sm:p-6 print:border-black">
          <h2 className="font-semibold">Linked petty cash voucher</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              {canAccessRoute(user.role, "/vouchers") && (user.role !== "custodian" || Boolean(assignments?.length)) ? (
                <Link href={`/vouchers/${voucher.id}`} className="font-mono font-semibold underline underline-offset-4">{voucher.pcv_number}</Link>
              ) : (
                <p className="font-mono font-semibold">{voucher.pcv_number}</p>
              )}
              <p className="text-sm text-muted-foreground">{voucher.released_at ? `Cash released ${formatDateTime(voucher.released_at)}` : "Cash has not been released yet."}</p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-lg font-semibold tabular-nums">{formatPHP(voucher.amount)}</span>
              <StatusBadge status={voucher.status} />
            </div>
          </div>
        </section>
      ) : null}

      {voucher ? <VoucherLiquidationPanel voucherId={voucher.id} userId={user.id} /> : null}

      {user.role === "admin" && ["awaiting_approver", "approved", "voucher_created"].includes(request.status) ? (
        <RequestAmountCorrection id={id} requestNo={shortRef(request.request_no)} amount={Number(request.amount)} />
      ) : null}

      <RequestActions
        id={id}
        request={{ amount: Number(request.amount), purpose: request.purpose, fund_id: request.fund_id }}
        funds={editableFunds}
        canReview={canManage && request.status === "submitted"}
        canApproverReview={canApproverReview}
        canRelease={canPrepare}
        canPrepareByHand={canPrepare}
        canCancel={(request.requester_id === user.id || user.role === "admin") && ["submitted", "awaiting_approver", "approved"].includes(request.status)}
      />
    </div>
  );
}

function nextStep(
  status: string,
  ctx: { canManage: boolean; canApproverReview: boolean; reviewerName: string | null; isOwner: boolean; gated: boolean; approverNames: string[]; released: boolean; reviewNote: string | null; liquidation: string | null },
) {
  switch (status) {
    case "submitted":
      return ctx.canManage ? (
        <Callout tone="warning" title="This request needs your review">
          Check it, change the amount, purpose or fund if needed, then approve and release the cash in one tap. The voucher is made by itself.
        </Callout>
      ) : (
        <Callout tone="info" title={ctx.gated ? (ctx.isOwner ? "Waiting for the fund approver to review your request" : "Waiting for the fund approver") : ctx.isOwner ? "Waiting for a custodian to review your request" : "Waiting for custodian review"}>
          {ctx.gated ? `A custodian's own request is reviewed by the fund approver${ctx.approverNames.length ? `: ${ctx.approverNames.join(", ")}` : ""}.` : ctx.isOwner ? "You will get an email when it is approved or rejected." : "A custodian of this fund reviews it first."}
        </Callout>
      );
    case "awaiting_approver":
      return ctx.canApproverReview ? (
        <Callout tone="warning" title="This request needs your approval">
          It is above the fund&apos;s limit for one release. {ctx.reviewerName ? `${ctx.reviewerName} (the custodian) already checked it. ` : ""}Approve it so the custodian can release the cash, or reject it with a reason. You can also do this from Telegram.
        </Callout>
      ) : (
        <Callout tone="info" title={ctx.isOwner ? "Approved by the custodian. Waiting for the approver" : "Waiting for the approver"}>
          This request is above the fund&apos;s limit for one release, so an approver approves it after the custodian{ctx.approverNames.length ? `: ${ctx.approverNames.join(", ")}` : ""}. The cash comes after that.
        </Callout>
      );
    case "approved":
      return ctx.canManage ? (
        <Callout tone="warning" title="Approved. Next: release the cash">
          Choose Release cash below. The voucher is made by itself.
        </Callout>
      ) : (
        <Callout tone="info" title={ctx.gated ? "Approved. The fund approver will prepare your voucher" : "Approved. The custodian will prepare your voucher"}>
          Cash is handed over only after the voucher is released.
        </Callout>
      );
    case "rejected":
      return (
        <Callout tone="danger" title="This request was rejected">
          {ctx.reviewNote ? <>Reason: {ctx.reviewNote}</> : "No reason was given."}
        </Callout>
      );
    case "cancelled":
      return <Callout tone="neutral" title="This request was cancelled">It stays in the history and no new voucher can be created from it. If its cash was handed out and not used, open the voucher to see why it was cancelled and when the cash came back.</Callout>;
    case "voucher_created":
      if (ctx.released && ctx.liquidation === "flagged") {
        return <Callout tone="danger" title="The liquidation needs corrections">The custodian sent it back. Open the liquidation below, fix it and submit again.</Callout>;
      }
      if (ctx.released && ctx.liquidation === "submitted") {
        return <Callout tone="info" title="Liquidation submitted. Waiting for the custodian">Nothing more to do until they respond.</Callout>;
      }
      if (ctx.released && ctx.liquidation === "approved") {
        return <Callout tone="success" title="Liquidation approved">The expenses are accepted. Any cash to return or reimburse is settled with the custodian.</Callout>;
      }
      if (ctx.released && ctx.liquidation === "draft") {
        return <Callout tone="warning" title="Your liquidation is a draft">Finish it and submit it for review.</Callout>;
      }
      return ctx.released ? (
        <Callout tone="warning" title="Cash released. Next: file your liquidation">
          Report what you actually spent and attach the receipts. Use the Liquidation card below.
        </Callout>
      ) : (
        <Callout tone="info" title="Voucher created. Waiting for the cash to be released">
          The voucher may still need approval before the custodian can hand over the cash.
        </Callout>
      );
    default:
      return null;
  }
}

function Field({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-[13px] font-medium text-muted-foreground print:text-black">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd></div>;
}
