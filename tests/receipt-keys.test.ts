import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { RateLimitedError, ReceiptUnreadableError } from "@/lib/receipt-extraction";
import { readWithKeys } from "@/lib/receipt-reads";

const photo = new Blob([new Uint8Array([1])], { type: "image/png" });
const good = { supplier: "Shop", tin: "", tag: "", expense_date: "2026-12-20", plate: "", receipt_number: "", amount: "50.00", particulars: "Tape", warnings: [], tax_status: "unknown", tax_status_evidence: "", confidence: { amount: "high", expense_date: "high", particulars: "high", supplier: "high" } };
const ok = () => new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(good) } }] }));
const bad = (status: number, wait = "40") => new Response("{}", { status, headers: { "retry-after": wait } });
const keyOf = (init: RequestInit) => (init.headers as Record<string, string>).Authorization.slice(7);
const answers = (reply: (key: string, call: number) => Response) => {
  let call = 0;
  const mock = vi.fn(async (_url: string, init: RequestInit) => reply(keyOf(init), ++call));
  vi.stubGlobal("fetch", mock);
  return mock;
};

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "one");
  vi.stubEnv("GROQ_API_KEY_2", "two");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([401, 429, 500, 503])("uses the second key when the first answers %i", async (status) => {
  answers((key) => (key === "one" ? bad(status) : ok()));
  expect((await readWithKeys(photo, [], 0)).suggestion.amount).toBe("50.00");
});

it("tries once more after a hiccup on both keys", async () => {
  const mock = answers((_key, call) => (call <= 2 ? bad(503) : ok()));
  expect((await readWithKeys(photo, [], 0)).suggestion.amount).toBe("50.00");
  expect(mock).toHaveBeenCalledTimes(3);
});

it("asks to wait when a key is only at its limit, and gives up when the service is really down", async () => {
  answers((key) => (key === "one" ? bad(500) : bad(429)));
  await expect(readWithKeys(photo, [], 0)).rejects.toBeInstanceOf(RateLimitedError);
  const mock = answers(() => bad(503));
  await expect(readWithKeys(photo, [], 0)).rejects.not.toBeInstanceOf(RateLimitedError);
  expect(mock).toHaveBeenCalledTimes(4);
});

it("does not spend more reads on a photo that cannot be read", async () => {
  const mock = answers(() => new Response(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: "" } }] })));
  await expect(readWithKeys(photo, [], 0)).rejects.toBeInstanceOf(ReceiptUnreadableError);
  expect(mock).toHaveBeenCalledTimes(1);
});
