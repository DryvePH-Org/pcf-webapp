import { isQuiet } from "@/lib/quiet-hours";

// The approver has 24 hours from Accounting's approval. After that, one reminder an hour; 24 hours later still
// (48 hours after Accounting), the administrators are told once. Nothing is sent at night.
const HOUR = 60 * 60 * 1000;
// The scheduler runs about every minute, so "an hour since the last one" allows a little early.
const REMIND_EVERY = HOUR - 2 * 60 * 1000;
export const ADMIN_AFTER_OVERDUE = 24 * HOUR;

export type DeadlineState = {
  dueAt: Date;
  lastApproverReminder: Date | null;
  adminTold: boolean;
};

export function hoursOverdue(dueAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - dueAt.getTime()) / HOUR));
}

export function isOverdue(dueAt: Date, now: Date): boolean {
  return now.getTime() >= dueAt.getTime();
}

// What to send now for one replenishment waiting for its approver.
export function remindersDue(state: DeadlineState, now: Date): { approver: boolean; admin: boolean } {
  if (!isOverdue(state.dueAt, now) || isQuiet(now)) return { approver: false, admin: false };
  const approver = !state.lastApproverReminder || now.getTime() - state.lastApproverReminder.getTime() >= REMIND_EVERY;
  const admin = !state.adminTold && now.getTime() - state.dueAt.getTime() >= ADMIN_AFTER_OVERDUE;
  return { approver, admin };
}

// "Due in 5 h", "Overdue 3 h": the words the page, the list and Telegram show.
export function deadlineLabel(dueAt: Date, now: Date): string {
  const diff = dueAt.getTime() - now.getTime();
  if (diff > 0) {
    const hours = Math.floor(diff / HOUR);
    return hours >= 1 ? `Due in ${hours} h` : `Due in ${Math.max(1, Math.ceil(diff / 60000))} min`;
  }
  const late = hoursOverdue(dueAt, now);
  return late >= 1 ? `Overdue ${late} h` : "Overdue";
}
