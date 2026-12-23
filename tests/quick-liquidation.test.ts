import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/notifications/deliver", () => ({ notify: vi.fn(), recipientsByRole: vi.fn() }));

import {
  applyRead, clearOnes, isComplete, lineFromSaved, newPhotoLine, nextToCheck, noReceiptLine, problems, spentCents, toForm,
  type QuickLine,
} from "@/components/liquidations/quick/quick-state";
import { messagesFor, LANGS } from "@/i18n";
import { en } from "@/i18n/en";
import { tl } from "@/i18n/tl";
import { quickRead, type QuickRead } from "@/lib/quick-read";
import { afterReadFailure, pausedAt, PAUSE_AFTER_FAILURES } from "@/lib/reader-health";
import { saveLiquidationSchema, submitLiquidationSchema } from "@/lib/validators/liquidation";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const read = (over: Partial<QuickRead> = {}): QuickRead => ({
  particulars: "Diesel", amount: "1450.00", expense_date: "2026-12-15", plate: "",
  unsure: { amount: false, date: false, particulars: false }, notReceipt: false, same: "abc", ...over,
});
const photo = (n: number) => newPhotoLine(id(n), `liq/${id(n)}/a.jpg`, "");

describe("Quick Liquidation rules", () => {
  it("fills a read photo, and never overwrites what the requester typed", () => {
    let lines: QuickLine[] = [photo(1)];
    lines = [{ ...lines[0], amount: "1500", typed: ["amount"] }];
    lines = applyRead(lines, id(1), read({ unsure: { amount: true, date: true, particulars: false } }));
    expect(lines[0]).toMatchObject({ reading: false, particulars: "Diesel", amount: "1500", date: "2026-12-15", unread: null });
    // a typed amount needs no "please check"; the date still does
    expect(lines[0].unsure).toEqual({ amount: false, date: true, particulars: false });
  });

  it("a photo with no total becomes a cost to type", () => {
    const [line] = applyRead([photo(1)], id(1), read({ amount: "" }));
    expect(line.unread).toBe("blur");
    expect(problems(line)).toContain("amount");
  });

  it("spots the same receipt sent twice", () => {
    let lines = [photo(1), photo(2)];
    lines = applyRead(lines, id(1), read());
    lines = applyRead(lines, id(2), read());
    expect(lines[0].twice).toBe(false);
    expect(lines[1].twice).toBe(true);
    expect(clearOnes(lines).map((line) => line.id)).toEqual([id(1)]);
  });

  it("looks at unreadable and flagged costs first", () => {
    let lines = [photo(1), photo(2), photo(3)];
    lines = applyRead(lines, id(1), read({ same: "1" }));
    lines = applyRead(lines, id(2), read({ same: "2", unsure: { amount: true, date: false, particulars: false } }));
    lines = applyRead(lines, id(3), read({ same: "3", amount: "" }));
    expect(nextToCheck(lines)?.id).toBe(id(3));
    expect(nextToCheck(lines.filter((line) => line.id !== id(3)))?.id).toBe(id(2));
    // after Looks right, straight on to the next one in order
    expect(nextToCheck(lines, id(1))?.id).toBe(id(2));
  });

  it("a cost with no receipt needs all four fields and counts as checked", () => {
    const line = noReceiptLine(id(4), { amount: "50", particulars: "Tricycle", reason: "No receipt from driver", date: "2026-12-16" }, "");
    expect(line.checked).toBe(true);
    expect(isComplete(line)).toBe(true);
    expect(problems({ ...line, reason: "" })).toEqual(["reason"]);
  });

  it("a plate number typed in what-for is not accepted", () => {
    const [line] = applyRead([photo(1)], id(1), read({ particulars: "Diesel NBC 1234" }));
    expect(problems(line)).toContain("particulars");
  });

  it("saves only complete costs while working, and everything on submit", () => {
    let lines = [photo(1), photo(2)];
    lines = applyRead(lines, id(1), read());
    const base = { id: id(9), filing_date: "2026-12-17" };
    const working = toForm(base, "Operations", "", lines, true);
    expect(working.items.map((item) => item.id)).toEqual([id(1)]);
    expect(working.items[0].sheet_details).toEqual({ plate: "", expense_date: "2026-12-15" });
    expect(saveLiquidationSchema.safeParse(working).success).toBe(true);
    lines = applyRead(lines, id(2), read({ same: "other", amount: "60.50" }));
    const final = toForm(base, "Operations", "", lines, false);
    expect(submitLiquidationSchema.safeParse(final).success).toBe(true);
    expect(spentCents(lines)).toBe(151050);
  });

  it("a saved line comes back checked, and a failed read comes back to type", () => {
    const saved = { id: id(1), particulars: "Diesel", amount: "1450.00", receipt_path: "liq/x/a.jpg", extra_photos: [], no_receipt_reason: "", sheet_details: { plate: "", expense_date: "2026-12-15" } };
    expect(lineFromSaved(saved, null, false)).toMatchObject({ checked: true, date: "2026-12-15", unread: null });
    expect(lineFromSaved({ ...saved, particulars: "", amount: "" }, null, true)).toMatchObject({ checked: false, unread: "blur" });
  });
});

describe("what the requester sees from a read", () => {
  it("keeps the supplier and TIN out, and turns only total/date warnings into flags", () => {
    const shown = quickRead({
      suggestion: { supplier: "Petron", tin: "123-456-789-000", amount: "1450.00", expense_date: "2026-12-15", particulars: "Diesel", plate: "" },
      warnings: ["No seller TIN printed on receipt", "Transaction date is not clearly visible on the receipt."],
    });
    expect(shown).not.toHaveProperty("supplier");
    expect(shown).not.toHaveProperty("tin");
    expect(shown.unsure).toEqual({ amount: false, date: true, particulars: false });
    expect(shown.same).toMatch(/^[0-9a-f]{12}$/);
  });

  it("warns when the photo is the voucher, not a receipt", () => {
    expect(quickRead({ suggestion: {}, warnings: ["Document is a Petty Cash Voucher, not a sales receipt or invoice."] }).notReceipt).toBe(true);
  });

  it("copes with an old or broken stored read", () => {
    expect(quickRead(null)).toMatchObject({ amount: "", expense_date: "", same: "" });
    expect(quickRead({ suggestion: { expense_date: "Dec 15" } }).expense_date).toBe("");
  });
});

describe("the reading pause switch", () => {
  const now = new Date("2026-12-17T08:00:00Z");
  it(`pauses after ${PAUSE_AFTER_FAILURES} failures in a row and alerts at most once an hour`, () => {
    expect(afterReadFailure({ failures: 0, down_until: null, alerted_at: null }, now)).toMatchObject({ failures: 1, downUntil: null, alert: false });
    const tripped = afterReadFailure({ failures: PAUSE_AFTER_FAILURES - 1, down_until: null, alerted_at: null }, now);
    expect(tripped.alert).toBe(true);
    expect(pausedAt({ down_until: tripped.downUntil }, now)).toBe(true);
    expect(pausedAt({ down_until: tripped.downUntil }, new Date(now.getTime() + 6 * 60_000))).toBe(false);
    const again = afterReadFailure({ failures: PAUSE_AFTER_FAILURES, down_until: null, alerted_at: new Date(now.getTime() - 10 * 60_000).toISOString() }, now);
    expect(again.alert).toBe(false);
  });
});

describe("English and Tagalog", () => {
  const keysOf = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.entries(value).flatMap(([key, inner]) => (typeof inner === "function" || typeof inner !== "object" ? [`${prefix}${key}`] : keysOf(inner, `${prefix}${key}.`)))
      : [];

  it("Tagalog uses no word English does not have", () => {
    const english = new Set(keysOf(en));
    expect(keysOf(tl).filter((key) => !english.has(key))).toEqual([]);
  });

  it("every page translated so far is fully in Tagalog", () => {
    const tagalog = new Set(keysOf(tl));
    const missing = keysOf(en).filter((key) => !tagalog.has(key));
    expect(missing).toEqual([]);
  });

  it("a word missing in Tagalog shows in English", () => {
    for (const lang of LANGS) expect(typeof messagesFor(lang).quick.checkMore(2)).toBe("string");
    expect(messagesFor("tl").quick.next).toBe("Susunod");
    expect(messagesFor("en").quick.next).toBe("Next");
  });
});

it("a read that arrives after the photo was typed and saved changes nothing", () => {
  const typed = { ...newPhotoLine("a", "p.jpg", ""), particulars: "Diesel", amount: "500.00", date: "2026-12-20", reading: false, checked: true };
  const [line] = applyRead([typed], "a", { particulars: "Gas", amount: "900.00", expense_date: "2026-12-01", plate: "ABC 123", unsure: { amount: true, date: true, particulars: false }, notReceipt: true, same: "x" });
  expect(line).toEqual({ ...typed, same: "x" });
});
