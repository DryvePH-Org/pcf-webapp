import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { ageLabel, buildMonitor, type MonitorRequest, type MonitorVoucher } from "@/lib/monitor";
import { summaryText } from "@/lib/telegram/summary";

const FUND = "f1";
const now = new Date("2026-12-07T10:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();

const request = (over: Partial<MonitorRequest>): MonitorRequest => ({
  id: "r1", request_no: "BR-1", requester_name: "Juan", purpose: "Gas", amount: 500, status: "submitted", fund_id: FUND,
  created_at: hoursAgo(5), reviewed_at: null, approver_at: null, edited_at: null, ...over,
});
const voucher = (over: Partial<MonitorVoucher>): MonitorVoucher => ({
  id: "v1", pcv_number: "B-0001", payee: "Juan", particulars: "Gas", amount: 500, status: "released", fund_id: FUND,
  released_at: hoursAgo(10), updated_at: hoursAgo(10), budget_request_id: null, ...over,
});

function monitor(requests: MonitorRequest[], vouchers: MonitorVoucher[], liquidations: { voucher_id: string; status: string; updated_at: string }[] = [], low = false) {
  return buildMonitor({ requests, vouchers, liquidations, limits: new Map([[FUND, 3000]]), lowCash: new Set(low ? [FUND] : []) }, now);
}

describe("the approver's monitor", () => {
  it("shows open requests by stage and leaves finished ones out", () => {
    const rows = monitor(
      [request({}), request({ id: "r2", status: "awaiting_approver", amount: 4500, reviewed_at: hoursAgo(2) }), request({ id: "r3", status: "voucher_created" }), request({ id: "r4", status: "rejected" })],
      [],
    );
    expect(rows.map((row) => [row.ref && row.key, row.stage])).toEqual([
      ["r:r1", "requested"],
      ["r:r2", "waiting_approver"],
    ]);
    expect(rows[1].flags).toContain("large");
  });

  it("follows a released advance through its liquidation", () => {
    const stages = (status?: string) =>
      monitor([], [voucher({})], status ? [{ voucher_id: "v1", status, updated_at: hoursAgo(1) }] : [])[0].stage;
    expect(stages()).toBe("cash_out");
    expect(stages("draft")).toBe("cash_out");
    expect(stages("submitted")).toBe("receipts_in");
    expect(stages("flagged")).toBe("sent_back");
    expect(stages("approved")).toBe("to_review");
  });

  it("marks receipts late after 48 hours, flagged advances, custodian edits and low cash", () => {
    const [late] = monitor([], [voucher({ released_at: hoursAgo(50) })]);
    expect(late.flags).toContain("late");
    const [flagged] = monitor([], [voucher({ status: "rejected", released_at: hoursAgo(2) })]);
    expect(flagged.stage).toBe("flagged");
    const rows = monitor([request({ id: "r9", status: "voucher_created", edited_at: hoursAgo(20) })], [voucher({ budget_request_id: "r9" })], [], true);
    expect(rows[0].flags).toEqual(expect.arrayContaining(["edited", "low_cash"]));
  });

  it("puts the longest-waiting first and says how long", () => {
    const rows = monitor([request({ created_at: hoursAgo(1) })], [voucher({ released_at: hoursAgo(30) })]);
    expect(rows[0].key).toBe("v:v1");
    expect(ageLabel(hoursAgo(30), now)).toBe("30 h");
    expect(ageLabel(hoursAgo(72), now)).toBe("3 d");
    expect(ageLabel(hoursAgo(0.2), now)).toBe("just now");
  });
});

describe("the approver's Telegram summary", () => {
  it("lists only what is not zero, fund by fund", () => {
    const text = summaryText(
      [
        { fund: "Buying PCF", largeRequests: 1, toReview: 3, cashOut: 2, flagged: 0, replenishments: 1 },
        { fund: "Quiet & Co", largeRequests: 0, toReview: 0, cashOut: 0, flagged: 0, replenishments: 0 },
      ],
      "Your daily summary",
    );
    expect(text).toContain("<b>Buying PCF</b>");
    expect(text).toContain("1 large request to approve");
    expect(text).toContain("3 finished advances to review");
    expect(text).not.toContain("flagged");
    expect(text).not.toContain("Quiet");
  });

  it("is nothing at all when nothing waits", () => {
    expect(summaryText([{ fund: "F", largeRequests: 0, toReview: 0, cashOut: 0, flagged: 0, replenishments: 0 }], "x")).toBeNull();
  });
});
