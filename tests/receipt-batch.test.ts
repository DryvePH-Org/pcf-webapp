import { describe, expect, it } from "vitest";

import { fillablePatch, needsExtraction, runExtractionQueue, type BatchEvent, type BatchLine, type ExtractResult } from "@/lib/receipt-batch";

const line = (id: string, over: Partial<BatchLine> = {}): BatchLine => ({ id, path: `liq/${id}.jpg`, supplier: "", tin: "", ...over });
const ok = (supplier: string, tin: string, warnings: string[] = []): ExtractResult => ({ ok: true, suggestion: { supplier, tin }, warnings });

function harness(results: Record<string, ExtractResult[]>, options: { stopAfterCalls?: number } = {}) {
  const events: BatchEvent[] = [];
  const calls: string[] = [];
  const sleeps: number[] = [];
  let stop = false;
  const deps = {
    extract: async (l: BatchLine) => {
      calls.push(l.id);
      if (options.stopAfterCalls && calls.length >= options.stopAfterCalls) stop = true;
      const next = results[l.id]?.shift();
      if (!next) throw new Error("no answer");
      return next;
    },
    onEvent: (event: BatchEvent) => events.push(event),
    sleep: async (ms: number) => void sleeps.push(ms),
    shouldStop: () => stop,
    gapSeconds: 2,
  };
  return { deps, events, calls, sleeps };
}

describe("needsExtraction and fillablePatch", () => {
  it("reads a line that has a picture and lacks its supplier or TIN, treating N/A as empty", () => {
    expect(needsExtraction(line("a"))).toBe(true);
    expect(needsExtraction(line("a", { supplier: "JOLLIBEE", tin: "N/A" }))).toBe(true);
    expect(needsExtraction(line("a", { supplier: "JOLLIBEE", tin: "123-456-789-000" }))).toBe(false);
    expect(needsExtraction(line("a", { path: "" }))).toBe(false);
  });
  it("fills only empty fields and only the supplier and the TIN", () => {
    const suggestion = { supplier: "SM", tin: "111-222-333-000", amount: "999", expense_date: "2020-01-01" } as { supplier: string; tin: string };
    expect(fillablePatch(line("a"), suggestion)).toEqual({ supplier: "SM", tin: "111-222-333-000" });
    expect(fillablePatch(line("a", { supplier: "TYPED BY HAND" }), suggestion)).toEqual({ tin: "111-222-333-000" });
    expect(fillablePatch(line("a", { supplier: "A", tin: "B" }), suggestion)).toEqual({});
  });
});

describe("runExtractionQueue", () => {
  it("reads the pictures one at a time, in order, with a pause between them and none after the last", async () => {
    const h = harness({ a: [ok("A", "1")], b: [ok("B", "2")], c: [ok("C", "3")] });
    const summary = await runExtractionQueue([line("a"), line("b"), line("c")], h.deps);
    expect(h.calls).toEqual(["a", "b", "c"]);
    expect(summary).toMatchObject({ filled: 3, failed: 0, skipped: 0 });
    expect(h.sleeps).toHaveLength(4); // two gaps of 2 seconds
    const order = h.events.filter((e) => e.type === "status" && e.status === "reading").map((e) => (e as { id: string }).id);
    expect(order).toEqual(["a", "b", "c"]);
  });

  it("skips lines that are already filled in and never overwrites them", async () => {
    const h = harness({ b: [ok("NEW", "9")] });
    const summary = await runExtractionQueue([line("a", { supplier: "KEEP", tin: "KEEP-TIN" }), line("b")], h.deps);
    expect(h.calls).toEqual(["b"]);
    expect(summary).toMatchObject({ filled: 1, skipped: 1 });
    expect(h.events.find((e) => e.type === "fill" && e.id === "a")).toBeUndefined();
  });

  it("waits as long as the service asks, then carries on by itself", async () => {
    const h = harness({ a: [{ ok: false, error: "limit", retryAfter: 3 }, ok("A", "1")] });
    const summary = await runExtractionQueue([line("a")], h.deps);
    expect(h.calls).toEqual(["a", "a"]);
    expect(summary.filled).toBe(1);
    expect(h.events.filter((e) => e.type === "pause" && e.reason === "limit" && e.seconds > 0).map((e) => (e as { seconds: number }).seconds)).toEqual([4, 3, 2, 1]);
  });

  it("gives up on a line after the waits are used and goes on to the next one", async () => {
    const stuck: ExtractResult = { ok: false, error: "still limited", retryAfter: 1 };
    const h = harness({ a: [stuck, stuck, stuck, stuck], b: [ok("B", "2")] });
    const summary = await runExtractionQueue([line("a"), line("b")], h.deps);
    expect(summary).toMatchObject({ failed: 1, filled: 1, firstError: "still limited" });
    expect(h.calls.filter((id) => id === "a")).toHaveLength(4);
  });

  it("reports an unclear picture and a failure without stopping the queue", async () => {
    const h = harness({ a: [ok("", "")], b: [{ ok: false, error: "Use a receipt image up to 5 MB." }], c: [ok("C", "3", ["Check TIN"])] });
    const summary = await runExtractionQueue([line("a"), line("b"), line("c")], h.deps);
    expect(summary).toMatchObject({ unclear: 1, failed: 1, filled: 1, warnings: ["Check TIN"] });
  });

  it("stops when asked: the rest stay as they were", async () => {
    const h = harness({ a: [ok("A", "1")], b: [ok("B", "2")], c: [ok("C", "3")] }, { stopAfterCalls: 1 });
    const summary = await runExtractionQueue([line("a"), line("b"), line("c")], h.deps);
    expect(h.calls).toEqual(["a"]);
    expect(summary).toMatchObject({ filled: 1, stopped: 2 });
  });

  it("treats a thrown error as a failed line", async () => {
    const h = harness({});
    const summary = await runExtractionQueue([line("a")], h.deps);
    expect(summary.failed).toBe(1);
  });
});
