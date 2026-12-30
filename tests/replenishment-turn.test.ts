import { describe, expect, it } from "vitest";

import { hoursUntil, replenishmentTurn, type TurnInput } from "@/lib/replenishment-turn";

const row = (over: Partial<TurnInput> = {}): TurnInput => ({ status: "submitted", fundId: "f1", requestedBy: "cus", reviewedBy: null, approverId: null, ...over });
const custodian = { id: "cus", role: "custodian" as const };
const accounting = { id: "acc", role: "accounting" as const };
const approver = { id: "app", role: "approver" as const };
const admin = { id: "adm", role: "admin" as const };

describe("whose turn a replenishment is", () => {
  it("waits for Accounting first, while the preparer can still take vouchers out", () => {
    expect(replenishmentTurn(row(), accounting)).toMatchObject({ mine: true, review: true, approve: false, edit: false });
    expect(replenishmentTurn(row(), custodian)).toMatchObject({ mine: false, edit: true });
    expect(replenishmentTurn(row(), { id: "other", role: "custodian" })).toMatchObject({ mine: false, edit: false });
    expect(replenishmentTurn(row(), approver).mine).toBe(false);
  });

  it("goes to an approver who neither prepared nor reviewed it", () => {
    const reviewed = row({ status: "accounting_approved", reviewedBy: "acc" });
    expect(replenishmentTurn(reviewed, approver)).toMatchObject({ mine: true, approve: true });
    expect(replenishmentTurn(reviewed, admin)).toMatchObject({ mine: true, approve: true });
    expect(replenishmentTurn(reviewed, accounting)).toMatchObject({ mine: false, takeBack: true });
    expect(replenishmentTurn({ ...reviewed, reviewedBy: "adm" }, admin)).toMatchObject({ mine: false, approve: false });
    expect(replenishmentTurn({ ...reviewed, requestedBy: "app" }, approver).mine).toBe(false);
  });

  it("goes to the custodian who prepared it when they are also the approver of that fund", () => {
    const reviewed = row({ status: "accounting_approved", reviewedBy: "acc" });
    const both = { ...custodian, approvesFunds: ["f1"] };
    expect(replenishmentTurn(reviewed, both)).toMatchObject({ mine: true, approve: true, review: false, handOver: false });
    expect(replenishmentTurn(row(), both)).toMatchObject({ mine: false, approve: false, review: false });
    expect(replenishmentTurn({ ...reviewed, fundId: "f2" }, both).approve).toBe(false);
    expect(replenishmentTurn(reviewed, custodian).approve).toBe(false);
    expect(replenishmentTurn({ ...reviewed, reviewedBy: "cus" }, both).approve).toBe(false);
  });

  it("goes back to Accounting for the cash handover only after an approver approved it", () => {
    expect(replenishmentTurn(row({ status: "approved", approverId: "app" }), accounting)).toMatchObject({ mine: true, handOver: true, takeBack: true });
    expect(replenishmentTurn(row({ status: "approved" }), accounting).handOver).toBe(false);
    expect(replenishmentTurn(row({ status: "approved", approverId: "app" }), custodian).mine).toBe(false);
  });

  it("is nobody's turn once it is closed or rejected", () => {
    for (const status of ["closed", "rejected"] as const)
      for (const viewer of [custodian, accounting, approver, admin]) expect(Object.values(replenishmentTurn(row({ status, approverId: "app" }), viewer)).some(Boolean)).toBe(false);
  });
});

it("counts the hours left, and the hours late", () => {
  const now = new Date("2026-12-30T08:00:00Z");
  expect(hoursUntil(null, now)).toBeNull();
  expect(hoursUntil("2026-12-31T04:00:00Z", now)).toBe(20);
  expect(hoursUntil("2026-12-30T05:00:00Z", now)).toBe(-3);
});
