import "server-only";

// One waiting line for everything that uses Groq: receipt photos (Quick Liquidation, the custodian, Telegram, the
// background reader) and voice requests (the app and Telegram). Groq allows only so many requests and tokens a minute
// for each account and model, so instead of everyone asking at once and being refused, each call waits here for its
// turn and goes to whichever key has room. Voice goes first (someone is standing there), then people looking at a
// screen, then the background reader. Limits are learned from Groq's own answers, so a paid plan speeds up by itself.
//
// The app runs as one server process, so the line lives in memory. After a restart it starts from the free plan's
// limits and learns again; a wrong guess costs one refused call, which goes back in line.

export type GroqPriority = "voice" | "person" | "background";
export type GroqKind = { model: string; tokens: number };

// Everything is at its limit and the caller's waiting time is over. Nothing is broken.
export class GroqBusyError extends Error {
  constructor(public readonly seconds: number) {
    super(`Groq is at its limit for about ${seconds} seconds.`);
    this.name = "GroqBusyError";
  }
}

export const groqBase = () => process.env.GROQ_API_BASE || "https://api.groq.com";

export function groqKeys(env: Record<string, string | undefined> = process.env): string[] {
  return [...new Set([env.GROQ_API_KEY, env.GROQ_API_KEY_2].filter((key): key is string => Boolean(key)))];
}

// What one key may still do with one model. Both allowances refill little by little, the way Groq counts them.
type Slot = {
  tokenLimit: number;
  tokens: number;
  dayLimit: number;
  dayLeft: number;
  filledAt: number;
  // starts in the last minute
  starts: number[];
  blockedUntil: number;
  // it failed a moment ago (a wrong key, an outage): used only when no other key has room
  brokenUntil: number;
  inFlight: number;
};
type Job = {
  rank: number;
  since: number;
  kinds: GroqKind[];
  // key|model pairs that already failed for this job
  failed: Set<string>;
  start: (key: string, kind: GroqKind) => void;
};
type Line = {
  slots: Map<string, Slot>;
  jobs: Job[];
  // who asked first, for callers that come back to keep waiting
  tickets: Map<string, { since: number; seen: number }>;
  timer: ReturnType<typeof setTimeout> | null;
  // what a call to this model really used, learned from the answers
  used: Map<string, number>;
};

// Pages, actions and routes can each load their own copy of a file; the line must be the same one for all of them.
const holder = globalThis as typeof globalThis & { __pcfGroqLine?: Line };
const line = (): Line => (holder.__pcfGroqLine ??= { slots: new Map(), jobs: [], tickets: new Map(), timer: null, used: new Map() });
export function resetGroqLine() {
  const current = holder.__pcfGroqLine;
  if (current?.timer) clearTimeout(current.timer);
  holder.__pcfGroqLine = undefined;
}

const FREE = { tokens: 8000, day: 100, perMinute: 10 };
const RANK: Record<GroqPriority, number> = { voice: 0, person: 1, background: 2 };
const DAY = 86_400_000;
// the background reader leaves this part of the day's requests to people
const KEPT_FOR_PEOPLE = 0.4;
const LOOK_EVERY_MS = 250;
const TICKET_MS = 60_000;
// An answer has to come back before the connection itself is cut (100 seconds): no new try starts after this long
// (counted from the end of the waiting time).
const LAST_TRY_MS = 25_000;
const HICCUP_MS = 2_000;
const BROKEN_MS = 300_000;
// When the earliest turn is this much later than the caller can wait (a daily limit), it is told at once.
const HOPELESS_MS = 60_000;

const nameOf = (key: string, model: string) => `${key}|${model}`;

function slotOf(key: string, model: string, now: number): Slot {
  const { slots } = line();
  const name = nameOf(key, model);
  let slot = slots.get(name);
  if (!slot) {
    slot = { tokenLimit: FREE.tokens, tokens: FREE.tokens, dayLimit: FREE.day, dayLeft: FREE.day, filledAt: now, starts: [], blockedUntil: 0, brokenUntil: 0, inFlight: 0 };
    slots.set(name, slot);
  }
  const passed = Math.max(0, now - slot.filledAt);
  slot.tokens = Math.min(slot.tokenLimit, slot.tokens + (slot.tokenLimit * passed) / 60_000);
  slot.dayLeft = Math.min(slot.dayLimit, slot.dayLeft + (slot.dayLimit * passed) / DAY);
  slot.filledAt = now;
  slot.starts = slot.starts.filter((at) => now - at < 60_000);
  return slot;
}

const perMinute = (slot: Slot) => (slot.dayLimit > FREE.day ? Math.max(FREE.perMinute, Math.min(300, Math.floor(slot.dayLimit / 100))) : FREE.perMinute);
const costOf = (kind: GroqKind) => Math.round(line().used.get(kind.model) ?? kind.tokens);

// Milliseconds until this key could take the call; 0 is now.
function waitFor(slot: Slot, kind: GroqKind, rank: number, now: number): number {
  const waits = [slot.blockedUntil - now];
  const cost = Math.min(costOf(kind), slot.tokenLimit);
  if (kind.tokens && slot.tokens < cost) waits.push(((cost - slot.tokens) / slot.tokenLimit) * 60_000);
  const keep = rank === RANK.background ? slot.dayLimit * KEPT_FOR_PEOPLE : 0;
  if (slot.dayLeft < keep + 1) waits.push(((keep + 1 - slot.dayLeft) / slot.dayLimit) * DAY);
  const cap = perMinute(slot);
  if (slot.starts.length >= cap) waits.push(slot.starts[slot.starts.length - cap] + 60_000 - now);
  return Math.max(0, ...waits);
}

function run() {
  const state = line();
  state.timer = null;
  const now = Date.now();
  const keys = groqKeys();
  state.jobs.sort((a, b) => a.rank - b.rank || a.since - b.since);
  // a key someone earlier in line is waiting for is not given to someone behind them
  const held = new Set<string>();
  for (const job of [...state.jobs]) {
    const choices = job.kinds
      .flatMap((kind, order) => keys.map((key) => ({ key, kind, order, name: nameOf(key, kind.model), slot: slotOf(key, kind.model, now) })))
      .filter((choice) => !job.failed.has(choice.name));
    const free = choices
      .filter((choice) => !held.has(choice.name) && waitFor(choice.slot, choice.kind, job.rank, now) <= 0)
      // one that works, the preferred model first, then the key with the most room
      .sort((a, b) => Number(a.slot.brokenUntil > now) - Number(b.slot.brokenUntil > now) || a.order - b.order || b.slot.tokens - a.slot.tokens || b.slot.dayLeft - a.slot.dayLeft || a.slot.starts.length - b.slot.starts.length);
    if (!free.length) {
      for (const choice of choices) held.add(choice.name);
      continue;
    }
    const { key, kind, slot } = free[0];
    slot.tokens -= costOf(kind);
    slot.dayLeft -= 1;
    slot.starts.push(now);
    slot.inFlight += 1;
    state.jobs.splice(state.jobs.indexOf(job), 1);
    job.start(key, kind);
  }
  if (state.jobs.length) state.timer = setTimeout(run, LOOK_EVERY_MS);
}

// About how many seconds until a new caller would get its turn, given who is already waiting.
export function groqWaitSeconds(kinds: GroqKind[], priority: GroqPriority = "person", ticket?: string): number {
  const now = Date.now();
  const state = line();
  const rank = RANK[priority];
  const own = ticket ? state.tickets.get(ticket)?.since : undefined;
  const models = new Set(kinds.map((kind) => kind.model));
  const all = groqKeys().flatMap((key) => kinds.map((kind) => ({ kind, slot: slotOf(key, kind.model, now) })));
  const working = all.filter(({ slot }) => slot.brokenUntil <= now);
  const slots = working.length ? working : all;
  if (!slots.length) return 0;
  const first = Math.min(...slots.map(({ slot, kind }) => waitFor(slot, kind, rank, now)));
  const ahead = state.jobs.filter((job) => (job.rank < rank || (job.rank === rank && job.since < (own ?? now + 1))) && job.kinds.some((kind) => models.has(kind.model))).length;
  // how many calls a minute the keys that are not blocked can take together
  const pace = slots
    .filter(({ slot }) => slot.blockedUntil - now < 60_000)
    .reduce((sum, { slot, kind }) => sum + Math.min(perMinute(slot), kind.tokens ? slot.tokenLimit / Math.max(1, costOf(kind)) : Infinity), 0);
  return Math.ceil(first / 1000 + (ahead && pace ? (ahead / pace) * 60 : 0));
}

const seconds = (value: string | null) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

function learn(key: string, kind: GroqKind, response: Response) {
  const slot = slotOf(key, kind.model, Date.now());
  const read = (name: string) => {
    const value = response.headers.get(name);
    return value !== null && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
  };
  const tokenLimit = read("x-ratelimit-limit-tokens");
  const tokensLeft = read("x-ratelimit-remaining-tokens");
  const dayLimit = read("x-ratelimit-limit-requests");
  const dayLeft = read("x-ratelimit-remaining-requests");
  if (tokenLimit) slot.tokenLimit = tokenLimit;
  if (dayLimit) slot.dayLimit = dayLimit;
  // calls still on their way are not in Groq's number yet
  if (tokensLeft !== null) slot.tokens = tokensLeft - slot.inFlight * costOf(kind);
  if (dayLeft !== null) slot.dayLeft = dayLeft - slot.inFlight;
  if (response.status === 429) {
    const wait = seconds(response.headers.get("retry-after")) ?? 20;
    slot.blockedUntil = Math.max(slot.blockedUntil, Date.now() + wait * 1000);
  }
}

// The real size of a call, so the next ones are planned with it. Moves slowly, with a little room to spare.
export function noteGroqTokens(model: string, total: unknown) {
  if (typeof total !== "number" || !(total > 0)) return;
  const { used } = line();
  const before = used.get(model);
  used.set(model, Math.max(total, before === undefined ? total * 1.1 : before * 0.8 + total * 1.1 * 0.2));
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Waits for a turn and makes the call. A refused call ("slow down") goes back to its place in line. A failed one is
// tried with the other key or model, and all of them once more after a moment. Answers with a good response, or throws
// GroqBusyError (at the limit longer than the caller can wait) or the last failure.
export async function throughGroq(options: {
  priority: GroqPriority;
  // which models can do it, the preferred one first, with about how many tokens a call uses (0 when not counted)
  kinds: GroqKind[];
  maxWaitMs: number;
  lastTryMs?: number;
  // the same ticket keeps its place when the caller comes back to wait more
  ticket?: string;
  send: (key: string, model: string) => Promise<Response>;
}): Promise<{ response: Response; model: string }> {
  const { priority, kinds, maxWaitMs, lastTryMs = LAST_TRY_MS, ticket, send } = options;
  const keys = groqKeys();
  if (!keys.length) throw new Error("Groq is not configured.");
  const state = line();
  const began = Date.now();
  for (const [name, held] of state.tickets) if (began - held.seen > TICKET_MS) state.tickets.delete(name);
  const since = (ticket ? state.tickets.get(ticket)?.since : undefined) ?? began;
  if (ticket) state.tickets.set(ticket, { since, seen: began });

  const failed = new Set<string>();
  const total = keys.length * kinds.length;
  let round = 0;
  let last: unknown = null;
  for (;;) {
    const now = Date.now();
    const earliest = Math.min(...kinds.flatMap((kind) => keys.filter((key) => !failed.has(nameOf(key, kind.model))).map((key) => waitFor(slotOf(key, kind.model, now), kind, RANK[priority], now))));
    if (earliest > began + maxWaitMs - now + HOPELESS_MS) throw new GroqBusyError(Math.ceil(earliest / 1000));
    const turn = await new Promise<{ key: string; kind: GroqKind } | null>((resolve) => {
      const left = began + maxWaitMs - Date.now();
      const job: Job = {
        rank: RANK[priority], since, kinds, failed,
        start: (key, kind) => {
          clearTimeout(giveUp);
          resolve({ key, kind });
        },
      };
      const giveUp = setTimeout(() => {
        const at = state.jobs.indexOf(job);
        if (at >= 0) state.jobs.splice(at, 1);
        resolve(null);
      }, Math.max(0, left));
      state.jobs.push(job);
      if (state.timer) clearTimeout(state.timer);
      run();
    });
    if (!turn) {
      if (ticket) state.tickets.set(ticket, { since, seen: Date.now() });
      throw new GroqBusyError(Math.max(1, groqWaitSeconds(kinds, priority, ticket)));
    }
    const { key, kind } = turn;
    let response: Response | null = null;
    try {
      response = await send(key, kind.model);
    } catch (error) {
      last = error;
    } finally {
      slotOf(key, kind.model, Date.now()).inFlight -= 1;
    }
    if (response) {
      learn(key, kind, response);
      if (response.ok) {
        slotOf(key, kind.model, Date.now()).brokenUntil = 0;
        if (ticket) state.tickets.delete(ticket);
        return { response, model: kind.model };
      }
      // refused, not failed: back to the same place in line
      if (response.status === 429) continue;
      last = new Error(`Groq answered ${response.status}`);
    }
    // never the key or the content; the model and the status are enough to find the problem
    console.error("groq call failed with", kind.model, last instanceof Error ? last.message : "unknown error");
    failed.add(nameOf(key, kind.model));
    slotOf(key, kind.model, Date.now()).brokenUntil = Date.now() + BROKEN_MS;
    if (Date.now() - began > maxWaitMs + lastTryMs) throw last;
    if (failed.size >= total) {
      if (round++) throw last;
      failed.clear();
      await sleep(HICCUP_MS);
    }
  }
}
