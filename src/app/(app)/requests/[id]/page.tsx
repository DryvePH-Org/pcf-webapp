import { MessageSquareText } from "lucide-react";
import { AdvanceFrame, nowFor, type Now } from "@/components/advances/advance-frame";
import { NextAct } from "@/components/advances/next-act";
import { FileForPanel, loadFiling } from "@/components/liquidations/file-for-panel";
import { RequestPaper } from "@/components/requests/request-paper";
import { GlanceCard } from "@/components/shared/glance";
import { loadAdvanceStory, loadHolders } from "@/lib/advances-data";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintButton } from "@/components/layout/print-button";
import { RequestActions } from "@/components/requests/request-actions";
import { RequestAmountCorrection } from "@/components/admin/request-amount-correction";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { RequestStatusPill } from "@/components/shared/flow-status-pills";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/dates";
import { shortRef } from "@/lib/refs";
import { formatPHP, formatPHPBig } from "@/lib/money";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { approvesOwnFund, canAccessRoute, canPerform } from "@/lib/permissions";
import { requestStatusLabel } from "@/lib/request-status";
import { createAdminClient } from "@/lib/supabase/admin";
import { ask } from "@/lib/together";
import { getMessages } from "@/i18n/server";

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) {
    await requireUser("/requests");
    notFound();
  }
  const supabase = await createClient();
  const wf = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  // Asked while the person is checked; the database answers with their own access, and nothing is shown before the check.
  const asked = ask(wf.from("budget_requests").select("*").eq("id", id).maybeSingle());
  const vouchersAsked = ask(supabase.rpc("request_voucher_summary", { p_request_id: id }));
  const fundsAsked = ask(supabase.rpc("list_request_funds"));
  const user = await requireUser("/requests");
  const msgs = await getMessages();
  const m = msgs.requests.detail;
  const { data: request, error } = await asked;
  if (error) throw new Error(error.message);
  if (!request) notFound();
  // A request a person made by voice message on Telegram says so (what they said is kept with it).
  const telegramAsked = ask((createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>).from("telegram_drafts").select("id", { count: "exact", head: true }).eq("request_id", id));
  const storyAsked = ask(loadAdvanceStory({ requestId: id }));
  const holdersAsked = ask(loadHolders());
  const filingAsked = ask(vouchersAsked.then((summary) => (summary.data?.[0] ? loadFiling(summary.data[0].id, user.id) : null)));
  const actsAsked = user.role === "approver" ? ask(wf.rpc("approver_acts_in", { p_fund: request.fund_id })) : null;
  const assignmentsAsked = user.role === "custodian"
    ? ask(supabase.from("fund_custodians").select("fund_id").eq("fund_id", request.fund_id).eq("custodian_id", user.id))
    : { data: [], error: null };
  // only a custodian, an approver or an administrator may move a request to another fund
  const limitsAsked = canPerform(user.role, "request.review") && request.status === "submitted"
    ? ask(supabase.from("funds").select("id, name, per_txn_limit, is_active").order("name"))
    : null;
  const [{ data: vouchers, error: voucherError }, { data: funds, error: fundError }] = await Promise.all([vouchersAsked, fundsAsked]);
  if (voucherError) throw new Error(voucherError.message);
  if (fundError) throw new Error(fundError.message);
  const fund = funds.find(f => f.id === request.fund_id);
  // A custodian's own request goes to the fund's assigned approver, not to another custodian.
  const [{ data: assignments, error: assignmentError }, telegram, selfResult, gatedResult, approverResult, routesResult, preparesResult] = await Promise.all([
    assignmentsAsked,
    telegramAsked,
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
  if (assignmentError) throw new Error(assignmentError.message);
  const fromTelegram = (telegram.count ?? 0) > 0;
  if (gatedResult.error) throw new Error(gatedResult.error.message);
  if (approverResult.error) throw new Error(approverResult.error.message);
  if (preparesResult.error) throw new Error(preparesResult.error.message);
  const gated = Boolean(gatedResult.data);
  // A request that reaches the fund's approval limit waits for an independent approver after the custodian.
  const isFundApprover = user.role === "approver" ? Boolean((await actsAsked)?.data) : false;
  // A custodian who is also the fund's approver: their approval is final, whatever the amount and whoever asked.
  const ownApprover = approvesOwnFund(user, request.fund_id);
  const canApproverReview = request.status === "awaiting_approver"
    && (ownApprover || ((user.role === "admin" || (user.role === "approver" && isFundApprover))
      && ![request.requester_id, request.reviewed_by].includes(user.id)));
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
  const fundLimits = canManage && request.status === "submitted" ? (await limitsAsked)?.data : [];
  const editableFunds = (fundLimits ?? [])
    .filter(f => f.is_active || f.id === request.fund_id)
    .map(f => ({ id: f.id, name: f.name, perTxnLimit: approvesOwnFund(user, f.id) ? null : Number(f.per_txn_limit) }));
  const voucher = vouchers[0];
  const isOwner = request.requester_id === user.id;

  const [story, holders, filing] = await Promise.all([storyAsked, holdersAsked, filingAsked]);
  const w = msgs.advances;
  const next = msgs.requests.next;
  const row = story?.advance;
  const own = row ? nowFor(row, holders, w) : null;
  // the same card everywhere; these steps have more to say than the general words
  const now: Now | null =
    request.status === "submitted" ? { title: canManage ? w.now.yesNo(firstName(request.requester_name), formatPHPBig(request.amount)) : (own?.title ?? next.waitCustodian), body: canManage ? next.reviewBody : gated ? next.gatedBody(approverNames.join(", ")) : isOwner ? next.ownerEmail : next.custodianFirst }
    : request.status === "awaiting_approver" ? { title: canApproverReview ? w.now.yesNo(firstName(request.requester_name), formatPHPBig(request.amount)) : (own?.title ?? next.approverWait), body: canApproverReview ? next.approveBody(request.reviewer_name) : next.approverWaitBody(approverNames.join(", ")) }
    : request.status === "rejected" ? { title: next.rejectedTitle, body: rejectedNote(request) ? <>{next.reason} {rejectedNote(request)}</> : next.noReason, bad: true }
    : request.status === "cancelled" && row?.where === "past" ? { title: next.cancelledTitle, body: next.cancelledBody }
    : null;
  const canCancel = (isOwner || user.role === "admin") && ["submitted", "awaiting_approver", "approved"].includes(request.status);
  const facts: [string, string][] = [
    [gated ? m.reviewedByApprover : m.custodiansWhoReview, reviewerNames.join(", ") || m.noReviewer],
    [m.submitted, formatDateTime(request.created_at)],
    ...(request.edited_at ? [[request.reviewed_at && request.edited_at > request.reviewed_at ? m.correctedByAdmin : m.changedBeforeApproval, `${m.was(formatPHP(request.original_amount ?? request.amount), request.original_purpose ?? request.purpose)}${request.original_fund_name && request.original_fund_name !== request.fund_name ? ` · ${request.original_fund_name}` : ""}`] as [string, string]] : []),
    ...(request.reviewed_by && request.reviewed_by === request.requester_id ? [[m.reviewedBy, `${request.reviewer_name ?? "—"}${m.selfApproved}`] as [string, string]] : []),
  ];
  return (
    <>
      <AdvanceFrame
        story={story}
        holders={holders}
        isRequester={user.role === "requester"}
        w={w}
        here={{ paper: "request", title: request.purpose, line: `${request.requester_name} · ${request.fund_name} · ${shortRef(request.request_no)}${fromTelegram ? m.byTelegram : ""}` }}
        buttons={
          <>
            <PrintButton />
            <CsvExportButton filename={`${request.request_no}.csv`} header={["Request", "Name", "Fund", "Budget", "Purpose", "Status", "Review note"]} rows={[[request.request_no, request.requester_name, request.fund_name, request.amount, request.purpose, requestStatusLabel(request.status), request.review_note ?? ""]]} />
          </>
        }
        now={now}
        act={
          <>
            <RequestActions
              id={id}
              request={{ amount: Number(request.amount), purpose: request.purpose, fund_id: request.fund_id }}
              funds={editableFunds}
              canReview={canManage && request.status === "submitted"}
              canApproverReview={canApproverReview}
              canRelease={canPrepare}
              canPrepareByHand={canPrepare}
              canCancel={canCancel}
              solid={Boolean(row?.mine)}
            />
            {story ? <NextAct story={story} here="request" lastMode={user.liquidationMode ?? null} w={w} keepGoing={msgs.home.keepGoing} /> : null}
          </>
        }
        top={voucher ? <FileForPanel voucherId={voucher.id} filing={filing} /> : null}
        below={
          user.role === "admin" && ["awaiting_approver", "approved", "voucher_created"].includes(request.status) ? (
            <RequestAmountCorrection id={id} requestNo={shortRef(request.request_no)} amount={Number(request.amount)} />
          ) : null
        }
      >
        <GlanceCard icon={MessageSquareText} title={w.about} hint={w.aboutHint(shortRef(request.request_no))} width={story?.items.length ? "all" : "main"}>
          <div className="space-y-3">
            <RequestStatusPill status={request.status} />
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{request.purpose}</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[13px] text-muted-foreground">{label}</dt>
                  <dd className="text-[15px] [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </GlanceCard>
      </AdvanceFrame>
      <RequestPaper request={request} voucher={voucher} gated={gated} reviewerNames={reviewerNames} linkVoucher={canAccessRoute(user.role, "/vouchers") && (user.role !== "custodian" || Boolean(assignments?.length))} m={m} />
    </>
  );
}

const firstName = (name: string) => name.split(/\s+/)[0];
// who said no last: the approver, or the custodian
const rejectedNote = (request: { approver_id: string | null; approver_note: string | null; review_note: string | null }) => (request.approver_id ? request.approver_note : null) ?? request.review_note;
