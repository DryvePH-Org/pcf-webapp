import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { en } from "@/i18n/en";
import { auditChanges, auditDid, auditDoing, auditEvents, auditHref, auditSubject, buildAuditDiff, type AuditNames, type AuditRow } from "@/lib/audit";
import { auditUrl, readAuditFilters } from "@/lib/audit-url";

const w = en.audit;
const PERSON = "11111111-1111-4111-8111-111111111111", FUND = "22222222-2222-4222-8222-222222222222", RECORD = "33333333-3333-4333-8333-333333333333", OWNER = "44444444-4444-4444-8444-444444444444";
const names: AuditNames = { people: new Map([[PERSON, "Chris Custodian"]]), funds: new Map([[FUND, "Office"]]), records: new Map([[OWNER, "P-101"]]) };
let id = 0;
const row = (over: Partial<AuditRow>): AuditRow => ({ id: ++id, entity_type: "vouchers", entity_id: RECORD, action: "update", actor_id: PERSON, old_data: null, new_data: null, created_at: "2026-12-30T01:00:00+00:00", ...over });

describe("buildAuditDiff", () => {
  it("lists every field when there is no row before", () => {
    expect(buildAuditDiff(null, { status: "draft", amount: 100 })).toEqual([{ field: "amount", before: null, after: 100 }, { field: "status", before: null, after: "draft" }]);
  });
  it("only gives the fields whose value changed, without the bookkeeping ones", () => {
    expect(buildAuditDiff({ status: "released", amount: 100, updated_at: "a" }, { status: "approved", amount: 100, updated_at: "b" })).toEqual([{ field: "status", before: "released", after: "approved" }]);
    expect(buildAuditDiff({ list: [{ a: 1 }] }, { list: [{ a: 1 }] })).toEqual([]);
    expect(buildAuditDiff(null, null)).toEqual([]);
  });
});

describe("what was done", () => {
  it("says a status in words", () => {
    expect(auditDid(row({ action: "status_change", old_data: { status: "draft" }, new_data: { status: "released" } }), w)).toBe("released the cash");
    expect(auditDid(row({ entity_type: "liquidations", action: "status_change", new_data: { status: "flagged" } }), w)).toBe("flagged a liquidation for correction");
  });
  it("says what a custodian who is also the approver did with their own", () => {
    const self = (entity_type: string, step: string) => auditDid(row({ entity_type, action: "self_approval", new_data: { step } }), w);
    expect(self("replenishments", "replenishment_approved")).toBe("decided on a replenishment they prepared");
    expect(self("vouchers", "voucher_approved")).toBe("approved a voucher they prepared");
    expect(self("budget_requests", "approver_step")).toBe("took the custodian's and the approver's step on a request");
    expect(self("vouchers", "cash_released")).toBe("released their own cash");
    expect(self("liquidations", "reimbursement_approved")).toBe("approved their own extra reimbursement");
    const turned = (before: string | null, after: string | null) => auditDid(row({ entity_type: "funds", old_data: { custodian_approver: before }, new_data: { custodian_approver: after } }), w);
    expect(turned(null, "Chris")).toBe("made a custodian the approver too");
    expect(turned("Chris", null)).toBe("ended a custodian being the approver too");
  });
  it("knows who was added to a fund and who was taken away", () => {
    expect(auditDoing(row({ entity_type: "funds", new_data: { fund_id: FUND, custodian_id: PERSON } }))).toBe("funds.custodian_added");
    expect(auditDoing(row({ entity_type: "funds", old_data: { fund_id: FUND, approver_id: PERSON } }))).toBe("funds.approver_removed");
    expect(auditDoing(row({ entity_type: "funds", old_data: { custodian_self_approval: false }, new_data: { custodian_self_approval: true } }))).toBe("funds.self_on");
  });
  it("tells a password reset, a role and a person's own settings apart", () => {
    expect(auditDoing(row({ entity_type: "profiles", new_data: { password: "reset by an administrator" } }))).toBe("profiles.password");
    expect(auditDoing(row({ entity_type: "profiles", old_data: { role: "requester" }, new_data: { role: "custodian" } }))).toBe("profiles.role");
    expect(auditDoing(row({ entity_type: "profiles", entity_id: PERSON, old_data: { language: "en" }, new_data: { language: "tl" } }))).toBe("profiles.own");
  });
  it("still says something for a record or an action it does not know", () => {
    expect(auditDid(row({ entity_type: "new_table", action: "insert" }), w)).toBe("made a change");
    expect(auditDid(row({ entity_type: "new_table", action: "delete" }), w)).toBe("removed a record");
    expect(auditDid(row({ entity_type: "data_deletion", action: "DELETE" }), w)).toBe("deleted old data");
  });
  // every status the database can hold has its own sentence
  it("has words for every status", () => {
    const statuses = {
      budget_requests: ["awaiting_approver", "approved", "rejected", "cancelled", "voucher_created"], vouchers: ["draft", "submitted", "approved", "released", "closed", "rejected", "void"],
      liquidations: ["draft", "submitted", "flagged", "approved"], replenishments: ["draft", "submitted", "accounting_approved", "approved", "rejected", "closed"], overdraw_approvals: ["approved", "declined", "used"],
    };
    for (const [type, list] of Object.entries(statuses)) for (const status of list) expect(w.did[`${type}.${status}`], `${type}.${status}`).toBeTruthy();
  });
});

describe("one press of a button is one line", () => {
  it("puts the rows of the same moment and person together, the main one first", () => {
    const request = row({ entity_type: "budget_requests", action: "status_change", new_data: { status: "voucher_created" } });
    const made = row({ action: "insert", new_data: { status: "draft" } });
    const released = row({ action: "status_change", new_data: { status: "released" } });
    const other = row({ created_at: "2026-12-30T00:59:00+00:00" });
    const events = auditEvents([released, made, request, other]);
    expect(events).toHaveLength(2);
    expect(events[0].main).toBe(released);
    expect(events[0].rows).toHaveLength(3);
  });
  it("keeps two people of the same moment apart", () => {
    expect(auditEvents([row({}), row({ actor_id: null })])).toHaveLength(2);
  });
});

describe("the details", () => {
  it("gives names, amounts and words instead of ids and codes", () => {
    const changes = auditChanges(row({ action: "status_change", old_data: { status: "draft", amount: 100, fund_id: FUND, prepared_by: null, flow_version: 1 }, new_data: { status: "rejected", amount: 1250.5, fund_id: FUND, prepared_by: PERSON, flow_version: 2 } }), names, w);
    expect(changes).toEqual([
      { label: "Amount", before: "₱100.00", after: "₱1,250.50" },
      { label: "Prepared by", before: "Empty", after: "Chris Custodian" },
      { label: "Status", before: "Draft", after: "Flagged" },
    ]);
  });
  it("shows what a new record holds, without the empty ones", () => {
    expect(auditChanges(row({ action: "insert", new_data: { amount: 10, note: "", payee: null, purpose: "Gas" } }), names, w)).toEqual([{ label: "Amount", before: null, after: "₱10.00" }, { label: "Purpose", before: null, after: "Gas" }]);
  });
  it("names the liquidation of a settlement and links to it", () => {
    const settled = row({ entity_type: "cash_settlements", action: "insert", new_data: { kind: "return", amount: 50, liquidation_id: OWNER, fund_id: FUND } });
    expect(auditSubject(settled, names, w)).toEqual({ what: "Liquidation P-101 · Office", amount: "₱50.00" });
    expect(auditHref(settled)).toBe(`/liquidations/${OWNER}`);
  });
  it("does not link to a record that is gone", () => {
    expect(auditHref(row({ action: "delete", old_data: { amount: 1 } }))).toBeNull();
    expect(auditHref(row({ action: "update" }))).toBe(`/vouchers/${RECORD}`);
  });
});

describe("the filters in the address", () => {
  it("reads what makes sense and leaves out the rest", () => {
    expect(readAuditFilters({ group: "funds", did: "void", who: PERSON, from: "2026-12-01", to: "2026-12-30", page: "3" })).toEqual({ group: "funds", did: "void", who: PERSON, from: "2026-12-01", to: "2026-12-30", page: 3 });
    expect(readAuditFilters({ group: "constructor", did: "x", who: "not-an-id", from: "2026-02-31", to: "soon", page: "-1" })).toEqual({ group: "", did: "", who: "", from: "", to: "", page: 1 });
  });
  it("writes them back", () => {
    const filters = readAuditFilters({ group: "funds", page: "2" });
    expect(auditUrl(filters)).toBe("/audit?group=funds&page=2");
    expect(auditUrl(filters, { group: "", page: 1 })).toBe("/audit");
  });
  // Manila days: a change at 6 in the morning belongs to that day
  it("cuts the days in Manila time", () => {
    const page = readFileSync("src/app/(app)/audit/page.tsx", "utf8");
    expect(page).toContain("T00:00:00+08:00");
    expect(page).toContain("T23:59:59.999999+08:00");
  });
});
