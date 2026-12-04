import { describe, expect, it } from "vitest";

import { isQuiet, manilaHour } from "@/lib/quiet-hours";
import { deadlineLabel, remindersDue } from "@/lib/replenishment-deadline";

// Manila is UTC+8: 10:00 in Manila is 02:00 UTC.
const manila = (day: number, hour: number, minute = 0) => new Date(Date.UTC(2026, 11, day, hour - 8, minute));

describe("quiet hours", () => {
  it("read the time in Manila", () => {
    expect(manilaHour(manila(5, 10))).toBe(10);
    expect(manilaHour(manila(5, 1))).toBe(1);
  });

  it("pause from 9 pm to 7 am", () => {
    expect(isQuiet(manila(5, 20, 59))).toBe(false);
    expect(isQuiet(manila(5, 21))).toBe(true);
    expect(isQuiet(manila(5, 23, 30))).toBe(true);
    expect(isQuiet(manila(6, 3))).toBe(true);
    expect(isQuiet(manila(6, 6, 59))).toBe(true);
    expect(isQuiet(manila(6, 7))).toBe(false);
  });
});

describe("replenishment reminders", () => {
  const due = manila(5, 10);

  it("send nothing before the deadline", () => {
    expect(remindersDue({ dueAt: due, lastApproverReminder: null, adminTold: false }, manila(5, 9, 59))).toEqual({ approver: false, admin: false });
  });

  it("remind the approver once the deadline passes, then once an hour", () => {
    expect(remindersDue({ dueAt: due, lastApproverReminder: null, adminTold: false }, manila(5, 10))).toEqual({ approver: true, admin: false });
    expect(remindersDue({ dueAt: due, lastApproverReminder: manila(5, 10), adminTold: false }, manila(5, 10, 30)).approver).toBe(false);
    expect(remindersDue({ dueAt: due, lastApproverReminder: manila(5, 10), adminTold: false }, manila(5, 11)).approver).toBe(true);
  });

  it("stay silent at night and start again at 7 am", () => {
    const lastAtNine = manila(5, 20);
    expect(remindersDue({ dueAt: due, lastApproverReminder: lastAtNine, adminTold: false }, manila(5, 22)).approver).toBe(false);
    expect(remindersDue({ dueAt: due, lastApproverReminder: lastAtNine, adminTold: false }, manila(6, 6, 30)).approver).toBe(false);
    expect(remindersDue({ dueAt: due, lastApproverReminder: lastAtNine, adminTold: false }, manila(6, 7)).approver).toBe(true);
  });

  it("tell the administrator once, 48 hours after Accounting (24 hours overdue)", () => {
    expect(remindersDue({ dueAt: due, lastApproverReminder: null, adminTold: false }, manila(6, 9, 59)).admin).toBe(false);
    expect(remindersDue({ dueAt: due, lastApproverReminder: null, adminTold: false }, manila(6, 10)).admin).toBe(true);
    expect(remindersDue({ dueAt: due, lastApproverReminder: null, adminTold: true }, manila(6, 15)).admin).toBe(false);
  });

  it("hold the administrator's message until 7 am when the 48 hours end at night", () => {
    const lateDue = manila(5, 22);
    expect(remindersDue({ dueAt: lateDue, lastApproverReminder: null, adminTold: false }, manila(6, 22, 30)).admin).toBe(false);
    expect(remindersDue({ dueAt: lateDue, lastApproverReminder: null, adminTold: false }, manila(7, 7)).admin).toBe(true);
  });

  it("label the time left or the time overdue", () => {
    expect(deadlineLabel(due, manila(5, 5))).toBe("Due in 5 h");
    expect(deadlineLabel(due, manila(5, 9, 40))).toBe("Due in 20 min");
    expect(deadlineLabel(due, manila(5, 10, 20))).toBe("Overdue");
    expect(deadlineLabel(due, manila(5, 13, 5))).toBe("Overdue 3 h");
  });
});
