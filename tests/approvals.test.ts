import { describe, expect, it } from "vitest";

import type { Advance } from "@/lib/advances";
import { approvalAmount, approvalKind, nextAfter } from "@/lib/approvals";

const row = (over: Partial<Advance>) => ({ mine: true, flagged: false, holder: "approver", state: "large", amount: 4000, spent: null, ...over }) as Advance;

describe("what waits for an approval", () => {
  it("names each decision", () => {
    expect(approvalKind(row({ state: "large" }))).toBe("largeRequest");
    expect(approvalKind(row({ state: "asked" }))).toBe("request");
    expect(approvalKind(row({ state: "voucher_approval" }))).toBe("largeVoucher");
    expect(approvalKind(row({ state: "check" }))).toBe("liquidation");
    expect(approvalKind(row({ state: "pay_approval" }))).toBe("reimbursement");
  });

  it("leaves out what is not this person's, what is flagged, and the custodian's own steps", () => {
    expect(approvalKind(row({ mine: false }))).toBeNull();
    expect(approvalKind(row({ flagged: true }))).toBeNull();
    expect(approvalKind(row({ state: "asked", holder: "custodian" }))).toBeNull();
    for (const state of ["ready", "take_back", "pay", "unused"] as const) expect(approvalKind(row({ state })), state).toBeNull();
  });

  it("shows the amount the decision is about", () => {
    expect(approvalAmount(row({ state: "large" }))).toBe(4000);
    expect(approvalAmount(row({ state: "check", spent: 3740.1 }))).toBe(3740.1);
    expect(approvalAmount(row({ state: "pay_approval", spent: 6000.5 }))).toBe(2000.5);
  });

  it("opens the next one after a decision, or the one before it at the end", () => {
    expect(nextAfter(["a", "b", "c"], "a")).toBe("b");
    expect(nextAfter(["a", "b", "c"], "c")).toBe("b");
    expect(nextAfter(["a"], "a")).toBeNull();
    expect(nextAfter(["a", "b"], "gone")).toBe("a");
  });
});
