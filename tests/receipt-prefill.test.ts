import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prefillFromReads, supplierKey, type ReadState } from "@/lib/receipt-prefill";
import { afterFailure, readerKeys } from "@/lib/receipt-reads";
import { RateLimitedError } from "@/lib/receipt-extraction";
import type { CustodianReceipt } from "@/lib/validators/custodian-receipts";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const line = (over: Partial<CustodianReceipt> = {}): CustodianReceipt => ({
  id: "l1", particulars: "Lunch", amount: "522.00", supplier: "", tin: "", tag: "", expense_date: "2026-11-19",
  plate: "", receipt_number: "", company: "", receipt_path: "liq/l1/a.jpg", physical_checked: false, ...over,
});
const done = (suggestion: Record<string, string>, warnings: string[] = []): ReadState => ({ status: "done", result: { suggestion, warnings } });

describe("the review opens already filled in", () => {
  it("fills empty supplier, TIN and tag from the photo, never the amount or the date", () => {
    const { lines, notes } = prefillFromReads(
      [line()],
      new Map([["liq/l1/a.jpg", done({ supplier: "Jollibee Foods Corporation", tin: "000-388-771-00026", tag: "Meals", amount: "522.00", expense_date: "2026-11-18" })]]),
      [],
      ["Meals"],
    );
    expect(lines[0]).toMatchObject({ supplier: "Jollibee Foods Corporation", tin: "000-388-771-00026", tag: "Meals", amount: "522.00", expense_date: "2026-11-19" });
    expect(notes.l1).toEqual({ from: ["photo"], state: "done", warnings: [] });
  });

  it("uses the TIN and tag a custodian confirmed before for the same supplier, and says when the photo disagrees", () => {
    const { lines, notes } = prefillFromReads(
      [line()],
      new Map([["liq/l1/a.jpg", done({ supplier: "MAPLETREE HOLDINGS, INC.", tin: "009-431-119-000", amount: "500.00" })]]),
      [{ supplier_key: supplierKey("Mapletree Holdings Inc."), supplier: "Mapletree Holdings Inc.", tin: "009-169-966-00002", tag: "CE - FUEL" }],
      ["CE - FUEL"],
    );
    expect(lines[0].tin).toBe("009-169-966-00002");
    expect(lines[0].tag).toBe("CE - FUEL");
    expect(notes.l1.from).toEqual(["photo", "memory"]);
    expect(notes.l1.warnings.join(" ")).toContain("009-431-119-000");
    expect(notes.l1.warnings.join(" ")).toContain("₱500.00");
  });

  it("never types over what is already there", () => {
    const { lines } = prefillFromReads(
      [line({ supplier: "Typed by hand", tin: "111-111-111-000", tag: "Meals" })],
      new Map([["liq/l1/a.jpg", done({ supplier: "Other", tin: "222-222-222-000", tag: "Fuel" })]]),
      [],
      [],
    );
    expect(lines[0]).toMatchObject({ supplier: "Typed by hand", tin: "111-111-111-000", tag: "Meals" });
  });

  it("says when a photo is still waiting or could not be read, and changes nothing", () => {
    const { lines, notes } = prefillFromReads(
      [line(), line({ id: "l2", receipt_path: "liq/l2/b.jpg" }), line({ id: "l3", receipt_path: "" })],
      new Map<string, ReadState>([["liq/l1/a.jpg", { status: "pending", result: null }], ["liq/l2/b.jpg", { status: "failed", result: null }]]),
      [],
      [],
    );
    expect(notes.l1.state).toBe("waiting");
    expect(notes.l2.state).toBe("failed");
    expect(notes.l3).toBeUndefined();
    expect(lines[0].supplier).toBe("");
  });

  it("matches suppliers whatever their case and punctuation", () => {
    expect(supplierKey("Golden Arches Dev. Corp.")).toBe(supplierKey("GOLDEN ARCHES DEV CORP"));
  });
});

describe("the background reader", () => {
  const now = new Date("2026-12-08T02:00:00Z");

  it("uses the backup key when there is one", () => {
    expect(readerKeys({ GROQ_API_KEY: "a", GROQ_API_KEY_2: "b" })).toEqual(["a", "b"]);
    expect(readerKeys({ GROQ_API_KEY: "a" })).toEqual(["a"]);
    expect(readerKeys({})).toEqual([]);
  });

  it("waits at a limit without using up a try", () => {
    const next = afterFailure(1, new RateLimitedError(20), now);
    expect(next.status).toBe("pending");
    expect(next.attempts).toBe(0);
    expect(next.notBefore.getTime() - now.getTime()).toBe(20_000);
  });

  it("tries again later after another problem, and gives up after three tries", () => {
    expect(afterFailure(1, new Error("timeout"), now)).toMatchObject({ status: "pending", attempts: 1 });
    expect(afterFailure(3, new Error("timeout"), now)).toMatchObject({ status: "failed", error: "timeout" });
  });
});
