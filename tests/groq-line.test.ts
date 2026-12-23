import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GroqBusyError, groqKeys, groqWaitSeconds, resetGroqLine, throughGroq, type GroqPriority } from "@/lib/groq-line";

const PHOTO = [{ model: "photo", tokens: 2700 }];
const SPEECH = [{ model: "a", tokens: 0 }, { model: "b", tokens: 0 }];

// Groq as the free plan behaves: tokens refill little by little, ten calls a minute, answers after a second.
function strictGroq(cost = 2700, limit = 8000) {
  const slots = new Map<string, { tokens: number; at: number; starts: number[]; day: number }>();
  const seen = { ok: 0, refused: 0 };
  const send = async (key: string, model: string) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const now = Date.now();
    const slot = slots.get(key + model) ?? { tokens: limit, at: now, starts: [], day: 100 };
    slots.set(key + model, slot);
    slot.tokens = Math.min(limit, slot.tokens + ((now - slot.at) * limit) / 60_000);
    slot.at = now;
    slot.starts = slot.starts.filter((at) => now - at < 60_000);
    if (slot.starts.length >= 10 || slot.tokens < cost || slot.day < 1) {
      seen.refused++;
      return new Response("{}", { status: 429, headers: { "retry-after": String(Math.max(1, Math.ceil(((cost - slot.tokens) / limit) * 60))) } });
    }
    slot.tokens -= cost;
    slot.starts.push(now);
    slot.day--;
    seen.ok++;
    return new Response("{}", { headers: { "x-ratelimit-limit-tokens": String(limit), "x-ratelimit-remaining-tokens": String(Math.floor(slot.tokens)), "x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": String(slot.day) } });
  };
  return { send, seen };
}
const ask = (send: (key: string, model: string) => Promise<Response>, over: Partial<Parameters<typeof throughGroq>[0]> = {}) =>
  throughGroq({ priority: "person", kinds: PHOTO, maxWaitMs: 600_000, send, ...over });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("GROQ_API_KEY", "one");
  vi.stubEnv("GROQ_API_KEY_2", "two");
  resetGroqLine();
});
afterEach(() => {
  resetGroqLine();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("the shared line for Groq", () => {
  it("uses both keys, once each when they are the same", () => {
    expect(groqKeys({ GROQ_API_KEY: "a", GROQ_API_KEY_2: "b" })).toEqual(["a", "b"]);
    expect(groqKeys({ GROQ_API_KEY: "a", GROQ_API_KEY_2: "a" })).toEqual(["a"]);
  });

  it("spreads a burst of 30 photos over time: all are read and Groq refuses none", async () => {
    const { send, seen } = strictGroq();
    const all = Promise.all(Array.from({ length: 30 }, () => ask(send)));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(await all).toHaveLength(30);
    expect(seen).toEqual({ ok: 30, refused: 0 });
  });

  it("takes voice first, then people, then the background, each in the order they came", async () => {
    vi.stubEnv("GROQ_API_KEY_2", "");
    const { send } = strictGroq();
    const order: string[] = [];
    const go = (name: string, priority: GroqPriority) => ask(send, { priority }).then(() => order.push(name));
    const all = [go("x", "person"), go("y", "person"), go("back", "background"), go("p1", "person"), go("p2", "person"), go("v", "voice")];
    await vi.advanceTimersByTimeAsync(600_000);
    await Promise.all(all);
    expect(order).toEqual(["x", "y", "v", "p1", "p2", "back"]);
  });

  it("keeps the place of someone who comes back to wait more", async () => {
    vi.stubEnv("GROQ_API_KEY_2", "");
    const { send } = strictGroq();
    const order: string[] = [];
    for (let i = 0; i < 4; i++) void ask(send);
    const early = ask(send, { maxWaitMs: 1000, ticket: "early" }).catch((error) => error);
    await vi.advanceTimersByTimeAsync(1100);
    const answer = await early;
    expect(answer).toBeInstanceOf(GroqBusyError);
    expect(answer.seconds).toBeGreaterThan(0);
    const late = ask(send, { ticket: "late" }).then(() => order.push("late"));
    const again = ask(send, { ticket: "early" }).then(() => order.push("early"));
    await vi.advanceTimersByTimeAsync(120_000);
    await Promise.all([late, again]);
    expect(order).toEqual(["early", "late"]);
  });

  it("puts a refused call back in line instead of failing it", async () => {
    let calls = 0;
    const done = ask(async () => (++calls <= 2 ? new Response("{}", { status: 429, headers: { "retry-after": "7" } }) : new Response("{}")));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(calls).toBe(2); // both keys are resting
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await done).response.ok).toBe(true);
  });

  it("goes to the other key when one is broken, and tries everything once more after a hiccup", async () => {
    const used: string[] = [];
    const first = ask(async (key) => { used.push(key); return new Response("{}", { status: key === "one" ? 401 : 200 }); });
    await vi.advanceTimersByTimeAsync(5_000);
    expect((await first).response.ok).toBe(true);
    expect(used).toContain("two");
    // the broken key is left alone while the other one has room
    used.length = 0;
    const next = ask(async (key) => { used.push(key); return new Response("{}"); });
    await vi.advanceTimersByTimeAsync(1_000);
    await next;
    expect(used).toEqual(["two"]);

    let calls = 0;
    const down = ask(async () => { calls++; throw new Error("network"); }, { kinds: SPEECH }).catch((error) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await down).message).toBe("network");
    expect(calls).toBe(8);
  });

  it("the background leaves the last part of the day to people", async () => {
    vi.stubEnv("GROQ_API_KEY_2", "");
    const low = async () => new Response("{}", { headers: { "x-ratelimit-limit-requests": "100", "x-ratelimit-remaining-requests": "20" } });
    await ask(low, { kinds: [{ model: "photo", tokens: 0 }] });
    const background = ask(low, { kinds: [{ model: "photo", tokens: 0 }], priority: "background", maxWaitMs: 5_000 }).catch((error) => error);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(await background).toBeInstanceOf(GroqBusyError);
    expect((await ask(low, { kinds: [{ model: "photo", tokens: 0 }] })).response.ok).toBe(true);
  });

  it("speeds up by itself on a paid plan", async () => {
    const paid = async () => new Response("{}", { headers: { "x-ratelimit-limit-tokens": "250000", "x-ratelimit-remaining-tokens": "247000", "x-ratelimit-limit-requests": "500000", "x-ratelimit-remaining-requests": "499000" } });
    await Promise.all([ask(paid), ask(paid)]);
    const all = Promise.all(Array.from({ length: 60 }, () => ask(paid)));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await all).toHaveLength(60);
  });

  it("says a daily limit is a long wait", async () => {
    const full = ask(async () => new Response("{}", { status: 429, headers: { "retry-after": "7200" } }), { maxWaitMs: 1000 }).catch((error) => error);
    await vi.advanceTimersByTimeAsync(2_000);
    expect((await full).seconds).toBeGreaterThan(7000);
    expect(groqWaitSeconds(PHOTO)).toBeGreaterThan(7000);
  });
});
