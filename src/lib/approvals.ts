import { differenceOf, type Advance, type State } from "@/lib/advances";

// What the Approvals page asks this person to decide. Handing over cash and settling stay on Cash advances: those are
// steps to do, not decisions to make.
export type ApprovalKind = "largeRequest" | "request" | "largeVoucher" | "liquidation" | "reimbursement" | "replenishment";

const KIND: Partial<Record<State, ApprovalKind>> = {
  large: "largeRequest",
  // a custodian's own request or liquidation: somebody else has to approve it
  asked: "request",
  check: "liquidation",
  voucher_approval: "largeVoucher",
  pay_approval: "reimbursement",
};

/** The approval this advance waits for from this person, or null. */
export const approvalKind = (row: Advance): ApprovalKind | null => (row.mine && !row.flagged && row.holder === "approver" ? (KIND[row.state] ?? null) : null);

/** What the decision is about: the extra to pay, what was spent, or the cash itself. */
export const approvalAmount = (row: Advance) => (row.state === "pay_approval" ? -differenceOf(row) : row.state === "check" ? (row.spent ?? row.amount) : row.amount);

/** The one to open after a decision: the next in the list, else the one before it. */
export function nextAfter(ids: readonly string[], id: string): string | null {
  const index = ids.indexOf(id);
  return ids[index + 1] ?? (index > 0 ? ids[index - 1] : null);
}
