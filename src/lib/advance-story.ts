import type { Advance } from "@/lib/advances";

// What the page of one advance shows around its papers: the steps with their dates, the money, and what happened, in
// order. Reading the records is in advances-data.ts.

export type StoryRequest = {
  requester_name: string; amount: number; status: string; created_at: string; edited_by?: string | null; edited_at: string | null; edit_note: string | null;
  reviewer_name: string | null; reviewed_at: string | null; review_note: string | null;
  approver_id: string | null; approver_name: string | null; approver_at: string | null; approver_note: string | null;
};
export type StoryVoucher = {
  status: string; created_at: string; updated_at: string; released_at: string | null; submitted_at: string | null; approved_at: string | null; reject_reason: string | null; void_reason: string | null;
  preparedBy: string | null; approvedBy: string | null; cancelled_at: string | null; returned_on: string | null;
};
export type StoryLiquidation = {
  status: string; amount_received: number; total_spent: number; reviewer_name: string | null; reviewed_at: string | null; sender: string;
  revisions: { created_at: string; status: string; reviewer_name: string | null; reviewed_at: string | null; review_note: string | null }[];
  settlement: { kind: string; amount: number; recorder_name: string; created_at: string; note: string | null } | null;
};
export type StoryRecords = { request: StoryRequest | null; voucher: StoryVoucher | null; liquidation: StoryLiquidation | null };

export const STEPS = ["asked", "given", "receipts", "checked", "settled"] as const;
export type StepKey = (typeof STEPS)[number];
export type StepState = "done" | "now" | "later" | "stopped";
export type StoryStep = { key: StepKey; state: StepState; at: string | null };

export function storySteps(advance: Pick<Advance, "where" | "state" | "created">, { request, voucher, liquidation }: StoryRecords): StoryStep[] {
  const last = liquidation?.revisions.at(-1);
  const at: Record<StepKey, string | null> = {
    asked: request?.created_at ?? advance.created,
    given: voucher?.released_at ?? null,
    receipts: liquidation && liquidation.status !== "draft" && liquidation.status !== "flagged" ? (last?.created_at ?? null) : null,
    checked: liquidation?.status === "approved" ? liquidation.reviewed_at : null,
    settled: liquidation?.settlement?.created_at ?? null,
  };
  const stopped = ["rejected", "cancelled", "void"].includes(advance.state);
  // cash that was given and never used: only its return is left, there are no receipts to wait for
  const unused = advance.state === "unused" || (stopped && Boolean(voucher?.released_at));
  const here = { asked: 0, ready: 1, out: 2, check: 3, settle: 4, done: 5, past: 5 }[advance.where];
  const stopAt = !stopped ? -1 : unused ? 4 : voucher || request?.approver_at || request?.status === "approved" ? 1 : 0;
  return STEPS.map((key, index) => {
    const skipped = unused && (key === "receipts" || key === "checked");
    const state: StepState = skipped ? "later" : stopped ? (index < stopAt ? "done" : index === stopAt ? "stopped" : "later") : index < here ? "done" : index === here ? "now" : "later";
    return { key, state, at: state === "done" || (state === "now" && key === "asked") ? at[key] : null };
  });
}

export type LogKey = "asked" | "changed" | "said" | "approved" | "rejected" | "prepared" | "submitted" | "voucherReturned" | "given" | "voucherApproved" | "flagged" | "filed" | "sentBack" | "checked" | "returned" | "paid" | "cancelled" | "cashBack" | "voided" | "refilled";
/** `day` is set instead of `at` where only the day is known. */
export type LogEntry = { key: LogKey; who: string | null; at: string | null; day?: string; amount?: number; note?: string | null };

/** Newest first. */
export function storyLog({ request, voucher, liquidation }: StoryRecords): LogEntry[] {
  const log: LogEntry[] = [];
  if (request) {
    log.push({ key: "asked", who: request.requester_name, at: request.created_at, amount: Number(request.amount) });
    if (request.edited_at) log.push({ key: "changed", who: null, at: request.edited_at, note: request.edit_note });
    if (request.reviewed_at) log.push({ key: request.status === "rejected" && !request.approver_id ? "rejected" : "said", who: request.reviewer_name, at: request.reviewed_at, note: request.review_note });
    if (request.approver_at) log.push({ key: request.status === "rejected" ? "rejected" : "approved", who: request.approver_name, at: request.approver_at, note: request.approver_note });
    if (request.status === "cancelled" && !voucher) log.push({ key: "cancelled", who: null, at: null });
  }
  if (voucher) {
    if (!request) log.push({ key: "prepared", who: voucher.preparedBy, at: voucher.created_at });
    if (voucher.status === "draft" && voucher.reject_reason) log.push({ key: "voucherReturned", who: null, at: voucher.updated_at, note: voucher.reject_reason });
    if (voucher.submitted_at) log.push({ key: "submitted", who: voucher.preparedBy, at: voucher.submitted_at });
    if (voucher.approved_at) log.push({ key: "voucherApproved", who: voucher.approvedBy, at: voucher.approved_at });
    if (voucher.released_at) log.push({ key: "given", who: voucher.preparedBy, at: voucher.released_at });
    if (voucher.status === "rejected") log.push({ key: "flagged", who: null, at: null, note: voucher.reject_reason });
    if (voucher.cancelled_at) log.push({ key: "cancelled", who: null, at: voucher.cancelled_at, note: voucher.void_reason });
    else if (voucher.status === "void") log.push({ key: "voided", who: null, at: voucher.updated_at, note: voucher.void_reason });
    if (voucher.returned_on) log.push({ key: "cashBack", who: null, at: null, day: voucher.returned_on });
    if (voucher.status === "closed") log.push({ key: "refilled", who: null, at: null });
  }
  if (liquidation) {
    for (const sent of liquidation.revisions) {
      log.push({ key: "filed", who: liquidation.sender, at: sent.created_at });
      if (sent.reviewed_at && (sent.status === "flagged" || sent.status === "approved")) log.push({ key: sent.status === "flagged" ? "sentBack" : "checked", who: sent.reviewer_name, at: sent.reviewed_at, note: sent.review_note });
    }
    // older ones kept the review only on the liquidation itself
    if (liquidation.status === "approved" && liquidation.reviewed_at && !log.some((entry) => entry.key === "checked")) log.push({ key: "checked", who: liquidation.reviewer_name, at: liquidation.reviewed_at });
    const paid = liquidation.settlement;
    if (paid) log.push({ key: paid.kind === "return" ? "returned" : "paid", who: paid.recorder_name, at: paid.created_at, amount: Number(paid.amount), note: paid.note });
  }
  // what has no time of its own is the latest thing that happened to it
  const when = (entry: LogEntry) => (entry.at ? new Date(entry.at).getTime() : entry.day ? new Date(`${entry.day}T23:59:59+08:00`).getTime() : Infinity);
  return log.map((entry, index) => ({ entry, index })).sort((a, b) => (when(b.entry) === when(a.entry) ? b.index - a.index : when(b.entry) > when(a.entry) ? 1 : -1)).map(({ entry }) => entry);
}
