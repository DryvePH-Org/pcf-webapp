import { liquidationDifference } from "@/lib/liquidation";

// The trail of one request: budget request > voucher (cash released) > liquidation > settlement.
// This file only decides what each step says and where it links; loading the records is in request-trail-data.ts.
export type TrailInput = {
  request: { id: string; ref: string; status: string } | null;
  voucher: { id: string; pcv: string; status: string; released: boolean } | null;
  liquidation: { id: string; status: string; received: string; spent: string } | null;
  settlement: { kind: string; amount: string } | null;
};
export type TrailKey = "request" | "voucher" | "liquidation" | "settlement";
export type TrailState = "done" | "waiting" | "stopped" | "todo";
export type TrailStep = {
  key: TrailKey;
  label: string;
  // the record's own number or a short status, shown under the label
  detail: string;
  state: TrailState;
  href: string | null;
  current: boolean;
};

// Every word the trail shows, so it can follow the person's language. English is the default.
export const TRAIL_EN = {
  request: "Budget request",
  voucher: "Voucher",
  liquidation: "Liquidation",
  settlement: "Settlement",
  rejected: "Rejected",
  cancelled: "Cancelled",
  awaitingApprover: "Awaiting the approver",
  awaitingReview: "Awaiting review",
  void: "Void",
  flagged: "Flagged",
  cashReleased: (pcv: string) => `${pcv} · cash released`,
  awaitingApproval: (pcv: string) => `${pcv} · awaiting approval`,
  notReleased: (pcv: string) => `${pcv} · not released yet`,
  toBePrepared: "To be prepared",
  notYet: "Not yet",
  approved: "Approved",
  needsCorrection: "Needs correction",
  awaitingCustodian: "Awaiting custodian review",
  draft: "Draft, not submitted",
  notFiled: "Not filed yet",
  afterCash: "After the cash is released",
  nothingToSettle: "Nothing to settle",
  cashReturned: (amount: string) => `Cash returned ${amount}`,
  reimbursed: (amount: string) => `Reimbursed ${amount}`,
  cashToReturn: (amount: string) => `Cash to return ${amount}`,
  reimbursementDue: (amount: string) => `Reimbursement due ${amount}`,
  afterReview: "After the review",
  lastStep: "Last step",
  allSettled: "Everything settled",
  stepOf: (step: number, of: number) => `Trail · step ${step} of ${of}`,
  states: { done: "done", waiting: "waiting", stopped: "stopped", todo: "not yet" } as Record<TrailState, string>,
  nav: "Request trail",
};
export type TrailWords = typeof TRAIL_EN;

const peso = (value: string) => `₱${Number(value).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function buildRequestTrail(input: TrailInput, here: TrailKey, w: TrailWords = TRAIL_EN): TrailStep[] {
  const { request, voucher, liquidation, settlement } = input;
  const steps: TrailStep[] = [];

  if (request) {
    const stopped = request.status === "rejected" || request.status === "cancelled";
    const waiting = request.status === "submitted" || request.status === "awaiting_approver";
    steps.push({
      key: "request",
      label: w.request,
      detail: stopped ? (request.status === "rejected" ? w.rejected : w.cancelled) : request.status === "awaiting_approver" ? w.awaitingApprover : waiting ? w.awaitingReview : request.ref,
      state: stopped ? "stopped" : waiting ? "waiting" : "done",
      href: `/requests/${request.id}`,
      current: here === "request",
    });
  }

  const requestOpen = request ? ["submitted", "awaiting_approver", "rejected", "cancelled"].includes(request.status) : false;
  if (voucher) {
    const stopped = voucher.status === "rejected" || voucher.status === "void";
    steps.push({
      key: "voucher",
      label: w.voucher,
      detail: voucher.status === "void" ? w.void : voucher.status === "rejected" ? w.flagged : voucher.released ? w.cashReleased(voucher.pcv) : voucher.status === "submitted" ? w.awaitingApproval(voucher.pcv) : w.notReleased(voucher.pcv),
      state: stopped ? "stopped" : voucher.released ? "done" : "waiting",
      href: `/vouchers/${voucher.id}`,
      current: here === "voucher",
    });
  } else {
    steps.push({
      key: "voucher",
      label: w.voucher,
      detail: request && !requestOpen ? w.toBePrepared : w.notYet,
      state: "todo",
      href: null,
      current: false,
    });
  }

  const cashOut = Boolean(voucher?.released);
  if (liquidation) {
    const stopped = liquidation.status === "flagged";
    const done = liquidation.status === "approved";
    steps.push({
      key: "liquidation",
      label: w.liquidation,
      detail: done ? w.approved : stopped ? w.needsCorrection : liquidation.status === "submitted" ? w.awaitingCustodian : w.draft,
      state: done ? "done" : stopped ? "stopped" : "waiting",
      href: `/liquidations/${liquidation.id}`,
      current: here === "liquidation",
    });
  } else {
    steps.push({
      key: "liquidation",
      label: w.liquidation,
      detail: cashOut ? w.notFiled : w.afterCash,
      state: cashOut ? "waiting" : "todo",
      href: null,
      current: false,
    });
  }

  if (liquidation?.status === "approved") {
    const difference = liquidationDifference(liquidation.received, liquidation.spent);
    const settled = Boolean(settlement) || difference.kind === "none";
    steps.push({
      key: "settlement",
      label: w.settlement,
      detail: difference.kind === "none" ? w.nothingToSettle : settlement ? (settlement.kind === "return" ? w.cashReturned : w.reimbursed)(peso(settlement.amount)) : (difference.kind === "return" ? w.cashToReturn : w.reimbursementDue)(peso(difference.amount)),
      state: settled ? "done" : "waiting",
      href: `/liquidations/${liquidation.id}#settlement`,
      current: here === "settlement",
    });
  } else {
    steps.push({
      key: "settlement",
      label: w.settlement,
      detail: liquidation ? w.afterReview : w.lastStep,
      state: "todo",
      href: null,
      current: false,
    });
  }
  return steps;
}

// Where the whole trail stands, in one short line for a list: the first step that is not done yet.
export function stageLabel(steps: TrailStep[], w: TrailWords = TRAIL_EN): string {
  const next = steps.find((step) => step.state !== "done");
  return next ? `${next.label}: ${next.detail}` : w.allSettled;
}
