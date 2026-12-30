import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { ageLabel } from "@/lib/monitor";
import { summaryText } from "@/lib/telegram/summary";

it("says how long something waits", () => {
  const now = new Date("2026-12-07T10:00:00Z");
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3600_000).toISOString();
  expect(ageLabel(hoursAgo(30), now)).toBe("30 h");
  expect(ageLabel(hoursAgo(72), now)).toBe("3 d");
  expect(ageLabel(hoursAgo(0.2), now)).toBe("just now");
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
