import Link from "@/components/shared/link";

import { RequestStatusPill } from "@/components/shared/flow-status-pills";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Messages } from "@/i18n";
import { formatDateTime } from "@/lib/dates";
import { formatPHP } from "@/lib/money";
import type { Database } from "@/lib/database.types";
import type { WorkflowDatabase } from "@/lib/workflow";

// The printed budget request. Only for paper: the screen shows the same facts in the frame of the advance.
export function RequestPaper({ request, voucher, gated, reviewerNames, linkVoucher, m }: {
  request: WorkflowDatabase["public"]["Tables"]["budget_requests"]["Row"];
  voucher: Database["public"]["Functions"]["request_voucher_summary"]["Returns"][number] | undefined;
  gated: boolean;
  reviewerNames: string[];
  linkVoucher: boolean;
  m: Messages["requests"]["detail"];
}) {
  return (
    <div className="hidden print:block print:space-y-4">
      <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6 print:rounded-none print:border-black print:bg-white print:text-black">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{m.heading}</h2>
            <p className="font-mono text-sm text-muted-foreground print:text-black" title={request.request_no}>{request.request_no}</p>
          </div>
          <RequestStatusPill status={request.status} className="print:border print:border-black print:bg-white print:text-black" />
        </div>
        <div className="rounded-lg bg-muted/60 p-4">
          <p className="text-xs font-medium text-muted-foreground print:text-black">{m.budgetRequested}</p>
          <p className="text-3xl font-semibold tabular-nums">{formatPHP(request.amount)}</p>
        </div>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Field label={m.name} value={request.requester_name} />
          <Field label={m.fund} value={request.fund_name} />
          <Field label={gated ? m.reviewedByApprover : m.custodiansWhoReview} value={reviewerNames.join(", ") || m.noReviewer} />
          <Field label={m.submitted} value={formatDateTime(request.created_at)} />
        </dl>
        <Field label={m.purpose} value={request.purpose} />
        {request.edited_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label={request.reviewed_at && request.edited_at > request.reviewed_at ? m.correctedByAdmin : m.changedBeforeApproval} value={`${m.was(formatPHP(request.original_amount ?? request.amount), request.original_purpose ?? request.purpose)}${request.original_fund_name && request.original_fund_name !== request.fund_name ? ` · ${request.original_fund_name}` : ""}`} />
            <Field label={m.changedOn} value={formatDateTime(request.edited_at)} />
            {request.edit_note ? <div className="sm:col-span-2"><Field label={m.whyChanged} value={request.edit_note} /></div> : null}
          </div>
        ) : null}
        {request.reviewed_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label={m.reviewedBy} value={`${request.reviewer_name ?? "—"}${request.reviewed_by === request.requester_id ? m.selfApproved : ""}`} />
            <Field label={m.reviewedOn} value={formatDateTime(request.reviewed_at)} />
            {request.review_note ? <div className="sm:col-span-2"><Field label={m.reviewNote} value={request.review_note} /></div> : null}
          </div>
        ) : null}
        {request.approver_at ? (
          <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
            <Field label={m.approvedByApprover} value={request.approver_name ?? "—"} />
            <Field label={m.approverDecidedOn} value={formatDateTime(request.approver_at)} />
            {request.approver_note ? <div className="sm:col-span-2"><Field label={m.approverNote} value={request.approver_note} /></div> : null}
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground print:text-black">{m.rules}</p>
      </section>

      {voucher ? (
        <section className="space-y-3 rounded-xl border p-4 sm:p-6 print:border-black">
          <h2 className="font-semibold">{m.linkedVoucher}</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              {linkVoucher ? (
                <Link href={`/vouchers/${voucher.id}`} className="font-mono font-semibold underline underline-offset-4">{voucher.pcv_number}</Link>
              ) : (
                <p className="font-mono font-semibold">{voucher.pcv_number}</p>
              )}
              <p className="text-sm text-muted-foreground">{voucher.released_at ? m.cashReleasedOn(formatDateTime(voucher.released_at)) : m.notReleased}</p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-lg font-semibold tabular-nums">{formatPHP(voucher.amount)}</span>
              <StatusBadge status={voucher.status} />
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-[13px] font-medium text-muted-foreground print:text-black">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{value}</dd></div>;
}
