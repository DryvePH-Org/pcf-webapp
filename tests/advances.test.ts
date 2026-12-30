import { describe, expect, it } from "vitest";

import { storyLog, storySteps, type StoryLiquidation, type StoryRequest, type StoryVoucher } from "@/lib/advance-story";
import {
  advanceHref, advancesHref, advanceWork, differenceOf, fromOldList, matches, readFilters, requestAdvance, sortAdvances, voucherAdvance,
  type LiquidationRow, type RequestRow, type Rights, type Viewer, type VoucherRow,
} from "@/lib/advances";

const NOW = new Date("2026-12-10T08:00:00Z");
const rights = (over: Partial<Rights> = {}): Rights => ({
  toApprover: new Set(), acts: new Set(["f1"]), self: new Set(), alsoApprover: new Set(), limits: new Map([["f1", { release: 5000, approval: 5000 }]]), fundNames: new Map([["f1", "Office"]]), ...over,
});
const custodian: Viewer = { id: "cust", role: "custodian" };
const approver: Viewer = { id: "appr", role: "approver" };
const requester: Viewer = { id: "req", role: "requester" };
const accounting: Viewer = { id: "acct", role: "accounting" };

const request = (over: Partial<RequestRow> = {}): RequestRow => ({
  id: "r1", request_no: "BR-1C76EED3AA", requester_id: "req", requester_name: "Rey Sample", fund_id: "f1", fund_name: "Old name", amount: 1000, purpose: "Fare to the bank", status: "submitted",
  created_at: "2026-12-10T01:00:00Z", reviewed_by: null, reviewed_at: null, approver_at: null, edited_at: null, ...over,
});
const receipts = (over: Partial<LiquidationRow> = {}): LiquidationRow => ({
  id: "l1", status: "submitted", owner_id: "req", employee_name: "Rey Sample", amount_received: 1000, total_spent: 740, updated_at: "2026-12-10T05:00:00Z", reviewed_at: null, reviewer_name: null, filed_by: null, reimbursement_approved_by: null, cash_settlements: null, ...over,
});
const voucher = (over: Partial<VoucherRow> = {}): VoucherRow => ({
  id: "v1", pcv_number: "P-001", previous_number: "PCV-9", payee: "Rey Sample", particulars: "Fare", amount: 1000, status: "approved", fund_id: "f1", prepared_by: "cust", voucher_date: "2026-12-09", created_at: "2026-12-09T01:00:00Z", updated_at: "2026-12-09T02:00:00Z",
  released_at: "2026-12-09T08:00:00Z", submitted_at: null, replenishment_id: null, budget_request_id: "r1", budget_requests: request({ status: "voucher_created" }), liquidations: null, advance_cancellations: null, ...over,
});
const at = (row: VoucherRow, viewer = custodian, with_ = rights()) => voucherAdvance(row, viewer, with_, NOW);

describe("where an advance is and whose turn it is", () => {
  it("a new request waits for the custodian, or for the approver when it is the custodian's own", () => {
    expect(requestAdvance(request(), custodian, rights())).toMatchObject({ where: "asked", state: "asked", holder: "custodian", mine: true, fund: "Office" });
    expect(requestAdvance(request(), approver, rights())).toMatchObject({ holder: "custodian", mine: false });
    const own = request({ requester_id: "cust" });
    const routed = rights({ toApprover: new Set(["f1:cust"]) });
    expect(requestAdvance(own, custodian, routed)).toMatchObject({ holder: "approver", mine: false, own: true });
    expect(requestAdvance(own, approver, routed)).toMatchObject({ holder: "approver", mine: true });
    expect(requestAdvance(own, approver, rights({ toApprover: new Set(["f1:cust"]), acts: new Set() })).mine).toBe(false);
  });

  it("a custodian decides on their own advance only where the fund allows it", () => {
    const own = request({ requester_id: "cust" });
    expect(requestAdvance(own, custodian, rights()).mine).toBe(false);
    expect(requestAdvance(own, custodian, rights({ self: new Set(["f1"]) })).mine).toBe(true);
  });

  it("a large request passed by the custodian waits for an approver who did not touch it", () => {
    const large = request({ status: "awaiting_approver", amount: 8000, reviewed_by: "cust", reviewed_at: "2026-12-10T02:00:00Z" });
    expect(requestAdvance(large, approver, rights())).toMatchObject({ state: "large", large: true, mine: true, since: "2026-12-10T02:00:00Z" });
    expect(requestAdvance({ ...large, reviewed_by: "appr" }, approver, rights()).mine).toBe(false);
    expect(requestAdvance(large, custodian, rights()).mine).toBe(false);
  });

  it("a custodian who is also the fund's approver decides on large ones, their own included", () => {
    const both = rights({ self: new Set(["f1"]), alsoApprover: new Set(["f1"]) });
    const large = request({ status: "awaiting_approver", amount: 8000, reviewed_by: "cust", reviewed_at: "2026-12-10T02:00:00Z" });
    expect(requestAdvance(large, custodian, both)).toMatchObject({ state: "large", mine: true });
    expect(requestAdvance({ ...large, requester_id: "cust" }, custodian, both).mine).toBe(true);
    expect(requestAdvance({ ...large, fund_id: "f2" }, custodian, both).mine).toBe(false);
    const extra = voucher({ amount: 4000, budget_requests: request({ requester_id: "cust", status: "voucher_created" }), liquidations: receipts({ owner_id: "cust", status: "approved", amount_received: 4000, total_spent: 6000, reviewed_at: "2026-12-10T06:00:00Z" }) });
    expect(at(extra, custodian, both)).toMatchObject({ state: "pay_approval", mine: true });
    expect(at(extra, custodian).mine).toBe(false);
  });

  it("only the person who prepared a voucher, or an administrator, can give the cash", () => {
    const draft = voucher({ status: "draft", released_at: null });
    expect(at(draft)).toMatchObject({ where: "ready", state: "ready", mine: true });
    expect(at(draft, { id: "other", role: "custodian" }).mine).toBe(false);
    expect(at(draft, { id: "adm", role: "admin" }).mine).toBe(true);
    expect(at({ ...draft, status: "submitted" }, approver)).toMatchObject({ state: "voucher_approval", holder: "approver", mine: true });
  });

  it("counts the 48 hours from the moment the cash was given", () => {
    expect(at(voucher(), requester)).toMatchObject({ where: "out", state: "out", holder: "requester", mine: true, hoursLeft: 24 });
    expect(at(voucher({ released_at: "2026-12-07T08:00:00Z" })).hoursLeft).toBe(-24);
    expect(at(voucher({ liquidations: receipts({ status: "flagged" }) }), requester)).toMatchObject({ where: "out", state: "sent_back", spent: null, mine: true });
    expect(at(voucher({ liquidations: receipts({ status: "draft", filed_by: "cust" }) }))).toMatchObject({ state: "started", mine: true });
  });

  it("receipts are checked by somebody else than the person who spent it", () => {
    const sent = voucher({ liquidations: receipts() });
    expect(at(sent)).toMatchObject({ where: "check", mine: true, spent: 740 });
    expect(at(sent, requester).mine).toBe(false);
    expect(at(sent, accounting).mine).toBe(false);
  });

  it("change goes back, extra is paid, and a large extra needs the approver first", () => {
    const settle = (over: Partial<LiquidationRow>, viewer = custodian) => at(voucher({ amount: 4000, liquidations: receipts({ status: "approved", reviewed_at: "2026-12-10T06:00:00Z", ...over }) }), viewer);
    expect(settle({ total_spent: 3740.1 })).toMatchObject({ where: "settle", state: "take_back", mine: true });
    expect(differenceOf(settle({ total_spent: 3740.1 }))).toBe(259.9);
    expect(settle({ total_spent: 4180 })).toMatchObject({ state: "pay", mine: true });
    expect(settle({ total_spent: 6000 })).toMatchObject({ state: "pay_approval", holder: "approver", mine: false });
    expect(settle({ total_spent: 6000 }, approver).mine).toBe(true);
    expect(settle({ total_spent: 6000, reimbursement_approved_by: "appr" })).toMatchObject({ state: "pay", mine: true });
    expect(settle({ total_spent: 4000 })).toMatchObject({ where: "done", holder: null, mine: false });
    expect(settle({ total_spent: 3740, cash_settlements: { created_at: "2026-12-10T07:00:00Z" } })).toMatchObject({ where: "done", since: "2026-12-10T07:00:00Z" });
  });

  it("cash that was never used still has to come back", () => {
    const cancelled = (returned_on: string | null) => voucher({ status: "void", advance_cancellations: { cancelled_at: "2026-12-10T03:00:00Z", returned_on } });
    expect(at(cancelled(null))).toMatchObject({ where: "settle", state: "unused", mine: true });
    expect(at(cancelled("2026-12-10"))).toMatchObject({ where: "past", state: "cancelled", mine: false });
    expect(at(voucher({ status: "closed", liquidations: receipts({ status: "approved" }) }))).toMatchObject({ where: "past", state: "refilled" });
  });

  it("a flagged voucher needs the custodian even when everything else is finished", () => {
    const flagged = voucher({ status: "rejected", liquidations: receipts({ status: "approved", total_spent: 1000 }) });
    expect(at(flagged)).toMatchObject({ where: "check", flagged: true, holder: "custodian", mine: true });
    expect(at(flagged, approver).mine).toBe(false);
  });
});

describe("the list", () => {
  const rows = [
    requestAdvance(request(), custodian, rights()),
    at(voucher({ id: "late", released_at: "2026-12-05T08:00:00Z" })),
    at(voucher({ id: "back", liquidations: receipts({ status: "approved", reviewed_at: "2026-12-10T06:00:00Z" }) })),
    at(voucher({ id: "flag", status: "rejected", liquidations: receipts() })),
  ];

  it("puts late and flagged ones first, then follows the steps", () => {
    expect(sortAdvances(rows).map((row) => row.key)).toEqual(["v:late", "v:flag", "r:r1", "v:back"]);
  });

  it("finds by name, purpose, number and old number", () => {
    for (const q of ["rey", "BANK", "p-001", "pcv-9"]) expect(matches(rows[1], readFilters({ q })), q).toBe(true);
    expect(matches(rows[1], readFilters({ q: "nothing" }))).toBe(false);
    expect(matches(rows[1], readFilters({ show: "late" }))).toBe(true);
    expect(matches(rows[2], readFilters({ show: "late" }))).toBe(false);
    expect(matches(rows[1], readFilters({ from: "2026-12-10" }))).toBe(false);
  });

  it("ignores filters it does not know", () => {
    expect(readFilters({ stage: "x", fund: "1; drop", from: "yesterday", show: "all" })).toEqual({ stage: "", fund: "", mine: false, show: "", q: "", from: "", to: "" });
  });

  it("counts each one once, a flagged one only as flagged", () => {
    expect(advanceWork(rows)).toMatchObject({ requests: 1, receipts: 0, flagged: 1, settlements: { count: 1, takeBack: 260, payOut: 0 }, total: 3 });
  });

  it("opens the paper of its step, and never one the person may not open", () => {
    expect(advanceHref(rows[0], "custodian")).toBe("/requests/r1");
    expect(advanceHref(rows[2], "custodian")).toBe("/liquidations/l1");
    expect(advanceHref(at(voucher(), requester), "requester")).toBe("/requests/r1");
    expect(advanceHref(at(voucher({ status: "draft", released_at: null }), requester), "requester")).toBe("/requests/r1");
  });

  it("sends links to the old lists to the right part of it", () => {
    expect(fromOldList("/requests", { status: "submitted" })).toBe("/advances?stage=asked");
    expect(fromOldList("/vouchers", { status: "rejected" })).toBe("/advances?show=flagged");
    expect(fromOldList("/liquidations", { status: "submitted", q: "rey" })).toBe("/advances?stage=check&q=rey");
    expect(fromOldList("/settlements", {})).toBe("/advances?stage=settle");
    expect(fromOldList("/monitor", {})).toBe("/advances");
    expect(advancesHref({ stage: "out", mine: true })).toBe("/advances?stage=out&mine=1");
  });
});

describe("the page of one advance", () => {
  const asked: StoryRequest = { requester_name: "Rey", amount: 1000, status: "voucher_created", created_at: "2026-12-09T01:00:00Z", edited_at: null, edit_note: null, reviewer_name: "Chris", reviewed_at: "2026-12-09T02:00:00Z", review_note: null, approver_id: null, approver_name: null, approver_at: null, approver_note: null };
  const given: StoryVoucher = { status: "approved", created_at: "2026-12-09T02:00:00Z", updated_at: "2026-12-09T02:00:00Z", released_at: "2026-12-09T03:00:00Z", submitted_at: null, approved_at: null, reject_reason: null, void_reason: null, preparedBy: "Chris", approvedBy: null, cancelled_at: null, returned_on: null };
  const sent: StoryLiquidation = {
    status: "approved", amount_received: 1000, total_spent: 740, reviewer_name: "Chris", reviewed_at: "2026-12-10T05:00:00Z", sender: "Rey",
    revisions: [
      { created_at: "2026-12-09T09:00:00Z", status: "flagged", reviewer_name: "Chris", reviewed_at: "2026-12-09T10:00:00Z", review_note: "Blurred" },
      { created_at: "2026-12-10T01:00:00Z", status: "approved", reviewer_name: "Chris", reviewed_at: "2026-12-10T05:00:00Z", review_note: null },
    ],
    settlement: { kind: "return", amount: 260, recorder_name: "Chris", created_at: "2026-12-10T06:00:00Z", note: null },
  };
  const states = (...args: Parameters<typeof storySteps>) => storySteps(...args).map((step) => step.state);

  it("shows one step as now, the ones before it as done", () => {
    expect(states({ where: "out", state: "out", created: "" }, { request: asked, voucher: given, liquidation: null })).toEqual(["done", "done", "now", "later", "later"]);
    expect(states({ where: "done", state: "done", created: "" }, { request: asked, voucher: given, liquidation: sent })).toEqual(["done", "done", "done", "done", "done"]);
  });

  it("shows where a rejected or cancelled one stopped", () => {
    expect(states({ where: "past", state: "rejected", created: "" }, { request: { ...asked, status: "rejected" }, voucher: null, liquidation: null })).toEqual(["stopped", "later", "later", "later", "later"]);
    expect(states({ where: "settle", state: "unused", created: "" }, { request: asked, voucher: { ...given, status: "void" }, liquidation: null })).toEqual(["done", "done", "later", "later", "now"]);
  });

  it("tells what happened, the newest first, with every time the receipts were sent back", () => {
    expect(storyLog({ request: asked, voucher: given, liquidation: sent }).map((entry) => entry.key)).toEqual(["returned", "checked", "filed", "sentBack", "filed", "given", "said", "asked"]);
    expect(storyLog({ request: null, voucher: { ...given, status: "closed" }, liquidation: null }).map((entry) => entry.key)).toEqual(["refilled", "given", "prepared"]);
  });
});
