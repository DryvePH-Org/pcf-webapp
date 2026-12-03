import { describe, expect, it } from "vitest";

import { readAge } from "@/lib/sheets/read-age";

const NOW = Date.parse("2026-12-03T04:00:00Z");
const ago = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

describe("readAge", () => {
  it.each([
    [0.2, "Read just now", false],
    [1, "Read 1 hour ago", false],
    [5, "Read 5 hours ago", false],
    [24, "Read 1 day ago", false],
    [47, "Read 1 day ago", false],
    [48, "Read 2 days ago", true],
    [125, "Read 5 days ago", true],
  ])("%s hours ago: %s (stale %s)", (hours, label, stale) => {
    expect(readAge(ago(hours), NOW)).toEqual({ label, stale });
  });
  it("a sheet never read, or with an unreadable date, counts as stale", () => {
    expect(readAge(null, NOW)).toEqual({ label: "Not read yet", stale: true });
    expect(readAge("not a date", NOW)).toEqual({ label: "Not read yet", stale: true });
  });
});
