import { describe, expect, it } from "vitest";

import { pastRequests, readRequestMode } from "@/lib/request-mode";

describe("how a budget request is started", () => {
  it("only knows voice and form", () => {
    expect(readRequestMode("voice")).toBe("voice");
    expect(readRequestMode("form")).toBe("form");
    expect(readRequestMode("other")).toBeNull();
    expect(readRequestMode(["voice"])).toBeNull();
    expect(readRequestMode(undefined)).toBeNull();
  });
});

describe("asking again for a past request", () => {
  const row = (fund_id: string, amount: number, purpose: string) => ({ fund_id, amount, purpose });
  it("keeps the newest three different ones", () => {
    const past = pastRequests([row("a", 500, "Gas"), row("a", 500, " gas "), row("b", 500, "Gas"), row("a", 12.5, "Toll"), row("a", 9, "Extra")], ["a", "b"]);
    expect(past.map((item) => [item.fund_id, item.amount, item.purpose])).toEqual([["a", "500.00", "Gas"], ["b", "500.00", "Gas"], ["a", "12.50", "Toll"]]);
  });
  it("leaves out funds the person can no longer request from", () => {
    expect(pastRequests([row("closed", 500, "Gas")], ["a"])).toEqual([]);
  });
});
