import { canPerform, type Role } from "@/lib/permissions";
import type { ReplenishmentStatus } from "@/lib/replenishment-status";

// Who may do what on one replenishment. The database checks the same again; this decides which buttons are shown.
export type TurnInput = { status: ReplenishmentStatus; requestedBy: string | null; reviewedBy: string | null; approverId: string | null };
export type Turn = {
  submit: boolean;
  /** Accounting's review */
  review: boolean;
  /** the approver's approval: never by the person who prepared or reviewed it */
  approve: boolean;
  handOver: boolean;
  /** Accounting may still reject after its own approval */
  takeBack: boolean;
  /** take vouchers out before Accounting reviews it */
  edit: boolean;
  /** this person has to act */
  mine: boolean;
};

export function replenishmentTurn(row: TurnInput, viewer: { id: string; role: Role }): Turn {
  const { status } = row;
  const preparer = viewer.role === "admin" || row.requestedBy === viewer.id;
  const submit = status === "draft" && canPerform(viewer.role, "replenishment.submit") && preparer;
  const review = status === "submitted" && canPerform(viewer.role, "replenishment.review");
  const approve = status === "accounting_approved" && ["admin", "approver"].includes(viewer.role) && ![row.requestedBy, row.reviewedBy].includes(viewer.id);
  const handOver = status === "approved" && canPerform(viewer.role, "replenishment.close") && Boolean(row.approverId);
  return {
    submit, review, approve, handOver,
    takeBack: (status === "approved" || status === "accounting_approved") && canPerform(viewer.role, "replenishment.review"),
    edit: (status === "draft" || status === "submitted") && preparer,
    mine: submit || review || approve || handOver,
  };
}

const HOUR = 3_600_000;
/** Whole hours until the approver's time is up; zero or less when it has passed. */
export const hoursUntil = (due: string | null, now: Date) => (due === null ? null : Math.ceil((new Date(due).getTime() - now.getTime()) / HOUR));
