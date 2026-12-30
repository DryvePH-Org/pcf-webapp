import type { ApprovalKind } from "@/lib/approvals";

/** One voucher to decide on, opened on the page itself. */
export type ApprovalItem = {
  // "pre" waits for approval before cash is released; "post" is a released voucher waiting for review.
  kind: "pre" | "post";
  /** changes when it comes back a second time */
  key: string;
  id: string;
  ref: string;
  payee: string;
  particulars: string;
  amount: number;
  /** only when the amount is above it */
  limit: number | null;
  category: string;
  fund: string;
  preparedBy: string;
  date: string;
  /** when it was submitted, or when the cash was released */
  since: string;
  receiptUrl: string | null;
  noReceiptReason: string | null;
};

/** One line of what waits. A voucher opens here; the others open their own page, where their buttons are on top. */
export type WaitingLine = {
  key: string;
  kind: ApprovalKind;
  person: string;
  title: string;
  note: string;
  amount: number;
  since: string;
  pill: { text: string; late: boolean };
  href?: string;
  voucherId?: string;
};
