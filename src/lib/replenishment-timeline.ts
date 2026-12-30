import { replenishments } from "@/i18n/en/replenishments";
import type { Messages } from "@/i18n";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPHP } from "@/lib/money";

// Who did what and when for one replenishment, in the order it happens, so nobody has to guess where it stands.
export type TimelineInput = {
  status: string;
  total: string;
  preparedBy: string;
  preparedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  // null when the fund keeps no sheet
  marker: { state: "waiting" | "encoding" | "encoded" | "attention"; number: number | null; at: string | null; error: string | null } | null;
  handedOverOn: string | null;
  handedOverAmount: string | null;
  handoverNote: string | null;
  recordedBy: string | null;
  recordedAt: string | null;
};
export type TimelineState = "done" | "waiting" | "stopped" | "todo";
// `at` is when a finished step was done
export type TimelineStep = { key: string; label: string; state: TimelineState; detail: string; at: string | null };

const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

export function buildReplenishmentTimeline(input: TimelineInput, w: Messages["replenishments"]["timeline"] = replenishments.timeline): TimelineStep[] {
  const rejected = input.status === "rejected";
  const closed = input.status === "closed";
  const approved = input.status === "approved" || closed;
  const steps: TimelineStep[] = [];
  const add = (key: string, label: string, state: TimelineState, detail: string, at: string | null = null) => steps.push({ key, label, state, detail, at });

  add("prepared", w.prepared, "done", joined(input.preparedBy, formatDateTime(input.preparedAt)), input.preparedAt);

  if (rejected) {
    const who = input.reviewedBy ? joined(input.reviewedBy, input.reviewedAt && formatDateTime(input.reviewedAt)) : w.notApproved;
    add("accounting", w.rejected, "stopped", `${who}${input.reviewNote ? `. ${input.reviewNote}` : ""}`, input.reviewedAt);
    return steps;
  }
  if (input.reviewedAt && input.reviewedBy) add("accounting", w.accountingDone, "done", joined(input.reviewedBy, formatDateTime(input.reviewedAt)), input.reviewedAt);
  else if (input.status === "submitted") add("accounting", w.accounting, "waiting", w.accountingWait);
  else add("accounting", w.accounting, "todo", w.accountingLater);

  if (input.approvedAt && input.approvedBy) add("approver", w.approverDone, "done", joined(input.approvedBy, formatDateTime(input.approvedAt)), input.approvedAt);
  else if (input.status === "accounting_approved") add("approver", w.approver, "waiting", w.approverWait);
  else add("approver", w.approver, "todo", w.approverLater);

  if (input.marker) {
    const { state, at, error } = input.marker;
    const marker = w.marker(input.marker.number);
    if (state === "encoded") add("sheet", w.sheet, "done", joined(w.sheetDone(marker), at && formatDateTime(at)), at);
    else if (state === "attention") add("sheet", w.sheet, "stopped", `${w.sheetStopped(marker)}${error ? `: ${error}` : ""}`);
    else add("sheet", w.sheet, approved ? "waiting" : "todo", approved ? w.sheetWait : w.sheetLater);
  }

  if (closed && input.handedOverOn) {
    const amount = input.handedOverAmount ?? input.total;
    const differs = Math.abs(Number(amount) - Number(input.total)) >= 0.01;
    const money = `${formatPHP(amount)}${differs ? ` (${w.approvedAmount(formatPHP(input.total))}${input.handoverNote ? `: ${input.handoverNote}` : ""})` : ""}`;
    const recorded = input.recordedBy ? `${w.recordedBy(input.recordedBy)}${input.recordedAt ? w.on(formatDateTime(input.recordedAt)) : ""}` : null;
    add("handover", w.handover, "done", joined(formatDate(input.handedOverOn), money, recorded), input.handedOverOn);
  } else if (closed) add("handover", w.handover, "done", joined(w.recorded(input.recordedBy), input.recordedAt && formatDateTime(input.recordedAt)), input.recordedAt);
  else if (input.status === "approved") add("handover", w.handover, "waiting", w.handoverWait);
  else add("handover", w.handover, "todo", w.handoverLater);

  add("budget", w.budget, closed ? "done" : "todo", closed ? joined(w.budgetDone, input.recordedAt && formatDateTime(input.recordedAt)) : w.budgetLater, closed ? input.recordedAt : null);
  return steps;
}
