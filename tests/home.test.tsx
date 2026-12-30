import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { DoNow, workRows, workTotal } from "@/components/home/do-now";
import { MyRequests } from "@/components/home/my-requests";
import { messagesFor } from "@/i18n";
import { addMoney, boxShare, fundMoney, hoursLeft, type FundRow } from "@/lib/home-money";
import { loadHomeWork } from "@/lib/home-work";
import type { Role } from "@/lib/permissions";
import type { Advance } from "@/lib/advances";

type Answer = { data?: unknown[]; error?: { message: string } | null; count?: number };
// answers by table and status, so a test says exactly what waits
const { answers, advances } = vi.hoisted(() => ({ answers: new Map<string, Answer>(), advances: { load: vi.fn() } }));
vi.mock("@/lib/advances-data", () => ({ loadAdvances: advances.load }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (_name: string, args: { p_fund: string }) => ({ data: args.p_fund === "mine" }),
    from: (table: string) => {
      let status = "";
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "in", "or", "order", "limit", "neq"]) chain[method] = () => chain;
      chain.eq = (column: string, value: string) => {
        if (column === "status") status = value;
        return chain;
      };
      chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null, count: 0, ...answers.get(status ? `${table}:${status}` : table) }).then(resolve);
      return chain;
    },
  }),
}));

const h = messagesFor("en").home;
const words = messagesFor("en").dashboard;
const load = (role: Role, approvesFunds: string[] = []) => loadHomeWork({ id: "me", role, approvesFunds });
const row = (over: Partial<Advance>): Partial<Advance> => ({ mine: true, flagged: false, amount: 1000, spent: null, ...over });
beforeEach(() => {
  answers.clear();
  advances.load.mockReset().mockResolvedValue({ rows: [] });
});

describe("what waits, by role", () => {
  it("gives each role only its own steps", async () => {
    const keys = async (role: Role) => workRows(await load(role), h, role).map((row) => row.key);
    expect(await keys("custodian")).toEqual(["requests", "toRelease", "receipts", "settlements"]);
    expect(await keys("accounting")).toEqual(["replenishmentsToCheck", "cashToHandOver"]);
    expect(await keys("approver")).toEqual(["largeRequests", "replenishmentsToApprove", "releasesToSee"]);
  });

  it("gives a custodian who is also the fund's approver those steps too, on the pages they may open", async () => {
    answers.set("replenishments:accounting_approved", { count: 1 });
    advances.load.mockResolvedValue({ rows: [row({ where: "asked", state: "large" })] });
    const rows = workRows(await load("custodian", ["mine"]), h, "custodian");
    expect(rows.find((item) => item.key === "largeRequests")).toMatchObject({ count: 1, href: "/advances?stage=asked" });
    expect(rows.find((item) => item.key === "replenishmentsToApprove")).toMatchObject({ count: 1, href: "/replenishments?stage=accounting_approved" });
    expect(rows.some((item) => item.href === "/approvals")).toBe(false);
  });

  it("counts the steps of a replenishment apart: Accounting checks, the approver approves, Accounting hands over", async () => {
    answers.set("replenishments:submitted", { count: 1 }).set("replenishments:accounting_approved", { count: 2 }).set("replenishments:approved", { count: 3 });
    expect(await load("accounting")).toMatchObject({ replenishmentsToCheck: 1, replenishmentsToApprove: null, cashToHandOver: 3 });
    expect(await load("approver")).toMatchObject({ replenishmentsToCheck: null, replenishmentsToApprove: 2, cashToHandOver: null });
  });

  it("shows an approver a daily step only when one waits for them", async () => {
    advances.load.mockResolvedValue({ rows: [row({ where: "check", state: "check" }), row({ where: "check", state: "check", mine: false }), row({ where: "settle", state: "pay_approval", spent: 6000 })] });
    const rows = workRows(await load("approver"), h, "approver");
    expect(rows.find((item) => item.key === "receipts")?.count).toBe(1);
    expect(rows.find((item) => item.key === "extraToApprove")?.count).toBe(1);
    expect(rows.some((item) => item.key === "requests")).toBe(false);
  });

  it("says how much cash to take back and pay out, only for what this person may record", async () => {
    advances.load.mockResolvedValue({ rows: [
      row({ where: "settle", state: "take_back", amount: 1000, spent: 740 }),
      row({ where: "settle", state: "pay", amount: 1000, spent: 1180 }),
      row({ where: "settle", state: "take_back", amount: 1000, spent: 1, mine: false }),
    ] });
    const work = await load("custodian");
    expect(work.settlements).toEqual({ count: 2, takeBack: 260, payOut: 180 });
    const html = renderToStaticMarkup(<DoNow work={work} h={h} role="custodian" />);
    expect(html).toContain("Cash return ₱260, reimburse ₱180");
  });

  it("does not count cash that is only there to be looked at as work", async () => {
    answers.set("vouchers:released", { count: 40 });
    advances.load.mockResolvedValue({ rows: [row({ where: "asked", state: "large" })] });
    expect(workTotal(workRows(await load("approver"), h, "approver"))).toBe(1);
  });

  it("shows a count that failed as unavailable, never as nothing waiting", async () => {
    advances.load.mockRejectedValue(new Error("unavailable"));
    const work = await load("custodian");
    expect(work.failed).toBe(true);
    const html = renderToStaticMarkup(<DoNow work={work} h={h} role="custodian" />);
    expect(html).toContain("Some counts could not be loaded");
    expect(html).not.toContain("Review budget requests");
  });
});

describe("my requests", () => {
  const user = { id: "me", full_name: "Test Person", role: "requester" };
  it("says so when they could not be read", async () => {
    answers.set("liquidations", { error: { message: "unavailable" } });
    const html = renderToStaticMarkup(await MyRequests({ user, always: true, h, words }));
    expect(html).toContain("Some attention items could not be loaded");
    expect(html).not.toContain("Nothing open");
  });
  it("puts a liquidation to fix first and stays away when there is nothing", async () => {
    expect(await MyRequests({ user, always: false, h, words })).toBeNull();
    answers.set("liquidations", { data: [
      { id: "1", pcv_number: "R-1", status: "submitted", total_spent: 100, amount_received: 100 },
      { id: "2", pcv_number: "R-2", status: "flagged", total_spent: 50, amount_received: 100 },
    ] });
    const html = renderToStaticMarkup(await MyRequests({ user, always: false, h, words }));
    expect(html.indexOf("Fix liquidation R-2")).toBeGreaterThan(-1);
    expect(html.indexOf("Fix liquidation R-2")).toBeLessThan(html.indexOf("Liquidation R-1"));
  });
});

describe("where the money is", () => {
  const fund = (over: Partial<FundRow> = {}): FundRow => ({ fund_id: "f", name: "Fund", fund_amount: 1000, released_vouchers_total: 600, expected_cash: 400, is_low: false, advances_pending_liquidation: 250, returns_due: 50, reimbursements_due: 20.1, ...over });
  const parts = (money: ReturnType<typeof fundMoney>) => Math.round((money.box + money.people + money.spent + money.onTheWay) * 100) / 100;

  it("splits a fund into parts that add up to it, to the centavo", () => {
    const money = fundMoney(fund(), 200);
    expect(money).toEqual({ fund: 1000, box: 429.9, people: 250, spent: 120.1, onTheWay: 200 });
    expect(parts(money)).toBe(1000);
  });
  it("never shows more on the way than was spent, and still adds up when the fund is below zero", () => {
    expect(fundMoney(fund(), 9999)).toMatchObject({ spent: 0, onTheWay: 320.1 });
    const below = fundMoney(fund({ expected_cash: -100, released_vouchers_total: 1100, advances_pending_liquidation: 1100, returns_due: 0, reimbursements_due: 0 }));
    expect(parts(below)).toBe(1000);
    expect(boxShare(below)).toBe(0);
  });
  it("adds funds together", () => {
    const both = addMoney([fundMoney(fund()), fundMoney(fund({ fund_amount: 500, expected_cash: 500, released_vouchers_total: 0, advances_pending_liquidation: 0, returns_due: 0, reimbursements_due: 0 }))]);
    expect(both.fund).toBe(1500);
    expect(parts(both)).toBe(1500);
  });
  it("counts the hours to the deadline", () => {
    const now = new Date("2026-12-29T00:00:00Z");
    expect(hoursLeft("2026-12-29T17:00:00Z", now)).toBe(17);
    expect(hoursLeft("2026-12-28T20:00:00Z", now)).toBe(-4);
  });
});
