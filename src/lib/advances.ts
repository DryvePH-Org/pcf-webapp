import { canAccessRoute, type Role } from "@/lib/permissions";
import { LIQUIDATION_HOURS } from "@/lib/monitor";
import { shortRef } from "@/lib/refs";

// One cash advance is one line, from asking to finished, whatever record it is in at the moment (budget request, voucher,
// liquidation, settlement). This file only decides where each one is and whose turn it is; reading the records is in
// advances-data.ts. The same answer feeds the Cash advances page, the counts on Home and the number in the menu.

export const STAGES = ["asked", "ready", "out", "check", "settle", "done"] as const;
export type Stage = (typeof STAGES)[number];
/** "past": refilled, rejected, cancelled or void. */
export type Where = Stage | "past";
export type State =
  | "asked" | "large"
  | "ready" | "voucher_approval"
  | "out" | "started" | "sent_back"
  | "check"
  | "take_back" | "pay" | "pay_approval" | "unused"
  | "done" | "refilling"
  | "refilled" | "rejected" | "cancelled" | "void";
export type Holder = "requester" | "custodian" | "approver";

export type RequestRow = {
  id: string; request_no: string; requester_id: string; requester_name: string; fund_id: string; fund_name: string; amount: number; purpose: string; status: string;
  created_at: string; reviewed_by: string | null; reviewed_at: string | null; approver_at: string | null; edited_at: string | null;
};
export type LiquidationRow = {
  id: string; status: string; owner_id: string; employee_name: string; amount_received: number; total_spent: number; updated_at: string; reviewed_at: string | null; reviewer_name: string | null; filed_by: string | null; reimbursement_approved_by: string | null;
  cash_settlements: { created_at: string } | null;
};
export type VoucherRow = {
  id: string; pcv_number: string; previous_number: string | null; payee: string; particulars: string; amount: number; status: string; fund_id: string; prepared_by: string; voucher_date: string; created_at: string; updated_at: string;
  released_at: string | null; submitted_at: string | null; replenishment_id: string | null; budget_request_id: string | null;
  budget_requests: RequestRow | null;
  liquidations: LiquidationRow | null;
  advance_cancellations: { cancelled_at: string; returned_on: string | null } | null;
};

export type Advance = {
  key: string;
  requestId: string | null;
  voucherId: string | null;
  liquidationId: string | null;
  ref: string;
  requestNo: string | null;
  previousRef: string | null;
  person: string;
  ownerId: string | null;
  what: string;
  fundId: string;
  fund: string;
  /** the cash asked for or given */
  amount: number;
  /** null until receipts are filed */
  spent: number | null;
  where: Where;
  state: State;
  /** the approver asked the custodian to look at the voucher again */
  flagged: boolean;
  /** who has it now; null when nobody has to do anything */
  holder: Holder | null;
  /** this person has to act */
  mine: boolean;
  /** it is this person's own cash */
  own: boolean;
  /** when it came to where it is */
  since: string;
  /** hours until the receipts are due, below zero when late; only while the cash is out */
  hoursLeft: number | null;
  /** above the fund's limit for one release */
  large: boolean;
  /** the custodian changed the request before approving it */
  edited: boolean;
  /** the day on it: the voucher's own date, or the day it was asked for */
  date: string;
  created: string;
};

/** What this person may do, asked from the database once for the whole list. The pairs are "fund:person". */
export type Rights = {
  /** requests, receipts and settlements of these people go to the fund's approver, not to a custodian */
  toApprover: ReadonlySet<string>;
  /** the funds this approver works in */
  acts: ReadonlySet<string>;
  /** the funds where this custodian is the approver too */
  alsoApprover: ReadonlySet<string>;
  /** the funds where this custodian may decide on their own advance */
  self: ReadonlySet<string>;
  /** each fund's limits */
  limits: ReadonlyMap<string, { release: number; approval: number }>;
  fundNames: ReadonlyMap<string, string>;
};
export type Viewer = { id: string; role: Role };
export const pairKey = (fund: string, person: string) => `${fund}:${person}`;

const HOUR = 3_600_000;
const manilaDay = (value: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value));
const cents = (value: number) => Math.round(value * 100);
/** Positive: change to take back. Negative: more was spent than given. */
export const differenceOf = (row: { amount: number; spent: number | null }) => (row.spent === null ? 0 : (cents(row.amount) - cents(row.spent)) / 100);

// Whose decision it is on somebody's advance, and whether that is this person.
function decision(viewer: Viewer, rights: Rights, fund: string, owner: string | null): { holder: Holder; mine: boolean } {
  const holder: Holder = owner !== null && rights.toApprover.has(pairKey(fund, owner)) ? "approver" : "custodian";
  const own = owner === viewer.id;
  if (viewer.role === "admin") return { holder, mine: !own };
  if (viewer.role === "custodian") return { holder, mine: holder === "custodian" && (!own || rights.self.has(fund)) };
  if (viewer.role === "approver") return { holder, mine: holder === "approver" && !own && rights.acts.has(fund) };
  return { holder, mine: false };
}
// A custodian who is also the fund's approver decides on their own too.
const approvesToo = (viewer: Viewer, rights: Rights, fund: string) => viewer.role === "custodian" && rights.alsoApprover.has(fund);
const approverTurn = (viewer: Viewer, rights: Rights, fund: string, not: (string | null)[]) =>
  approvesToo(viewer, rights, fund) || (!not.includes(viewer.id) && (viewer.role === "admin" || (viewer.role === "approver" && rights.acts.has(fund))));

export function requestAdvance(row: RequestRow, viewer: Viewer, rights: Rights): Advance {
  const amount = Number(row.amount);
  const base = {
    key: `r:${row.id}`, requestId: row.id, voucherId: null, liquidationId: null, ref: shortRef(row.request_no), requestNo: row.request_no, previousRef: null,
    person: row.requester_name, ownerId: row.requester_id, what: row.purpose, fundId: row.fund_id, fund: rights.fundNames.get(row.fund_id) ?? row.fund_name, amount, spent: null, flagged: false,
    own: row.requester_id === viewer.id, hoursLeft: null, large: amount > (rights.limits.get(row.fund_id)?.release ?? Infinity), edited: Boolean(row.edited_at), date: manilaDay(row.created_at), created: row.created_at,
  };
  if (row.status === "submitted") return { ...base, where: "asked", state: "asked", ...decision(viewer, rights, row.fund_id, row.requester_id), since: row.created_at };
  if (row.status === "awaiting_approver")
    return { ...base, where: "asked", state: "large", holder: "approver", mine: approverTurn(viewer, rights, row.fund_id, [row.requester_id, row.reviewed_by]), since: row.reviewed_at ?? row.created_at };
  if (row.status === "approved" || row.status === "voucher_created")
    return { ...base, where: "ready", state: "ready", ...decision(viewer, rights, row.fund_id, row.requester_id), since: row.approver_at ?? row.reviewed_at ?? row.created_at };
  return { ...base, where: "past", state: row.status === "cancelled" ? "cancelled" : "rejected", holder: null, mine: false, since: row.approver_at ?? row.reviewed_at ?? row.created_at };
}

export function voucherAdvance(row: VoucherRow, viewer: Viewer, rights: Rights, now: Date): Advance {
  const request = row.budget_requests;
  const liquidation = row.liquidations;
  const amount = Number(row.amount);
  // A voucher made without a request belongs to the person who prepared it.
  const ownerId = request?.requester_id ?? liquidation?.owner_id ?? (row.budget_request_id ? null : row.prepared_by);
  const filed = liquidation !== null && liquidation.status !== "draft" && liquidation.status !== "flagged";
  const spent = filed ? Number(liquidation.total_spent) : null;
  const flagged = row.status === "rejected";
  const base = {
    key: `v:${row.id}`, requestId: row.budget_request_id, voucherId: row.id, liquidationId: liquidation?.id ?? null, ref: row.pcv_number, requestNo: request?.request_no ?? null, previousRef: row.previous_number,
    person: request?.requester_name ?? liquidation?.employee_name ?? row.payee, ownerId, what: request?.purpose ?? row.particulars, fundId: row.fund_id, fund: rights.fundNames.get(row.fund_id) ?? request?.fund_name ?? "",
    amount, spent, flagged, own: ownerId === viewer.id, hoursLeft: null, large: amount > (rights.limits.get(row.fund_id)?.release ?? Infinity), edited: Boolean(request?.edited_at), date: row.voucher_date, created: row.created_at,
  };
  const nobody = { holder: null, mine: false } as const;
  const decide = decision(viewer, rights, row.fund_id, ownerId);

  if (row.status === "void") {
    const cancelled = row.advance_cancellations;
    if (cancelled && !cancelled.returned_on) return { ...base, where: "settle", state: "unused", ...decide, since: cancelled.cancelled_at };
    return { ...base, where: "past", state: cancelled ? "cancelled" : "void", ...nobody, since: row.updated_at };
  }
  if (row.status === "closed") return { ...base, where: "past", state: "refilled", ...nobody, since: row.updated_at };
  if (!row.released_at) {
    if (row.status === "submitted")
      return { ...base, where: "ready", state: "voucher_approval", holder: "approver", mine: approvesToo(viewer, rights, row.fund_id) || (row.prepared_by !== viewer.id && (viewer.role === "admin" || viewer.role === "approver")), since: row.submitted_at ?? row.updated_at };
    // only the person who prepared a voucher (or an administrator) can release it
    return { ...base, where: "ready", state: "ready", holder: decide.holder, mine: row.prepared_by === viewer.id || viewer.role === "admin", since: row.updated_at };
  }

  const flagTurn = flagged && (viewer.role === "custodian" || viewer.role === "admin") && !(viewer.role === "custodian" && base.own && !rights.self.has(row.fund_id));
  if (!filed) {
    const state: State = liquidation?.status === "flagged" ? "sent_back" : liquidation ? "started" : "out";
    const hoursLeft = Math.ceil((new Date(row.released_at).getTime() + LIQUIDATION_HOURS * HOUR - now.getTime()) / HOUR);
    // whoever fills it in for somebody has it too
    const filling = liquidation !== null && liquidation.filed_by === viewer.id;
    return { ...base, where: "out", state, holder: "requester", mine: base.own || filling || flagTurn, since: state === "sent_back" ? liquidation!.updated_at : row.released_at, hoursLeft };
  }
  if (liquidation.status === "submitted") {
    const filer = liquidation.filed_by === viewer.id && liquidation.owner_id !== viewer.id && viewer.role !== "custodian";
    return { ...base, where: "check", state: "check", ...decide, mine: (decide.mine && !filer) || flagTurn, since: liquidation.updated_at };
  }
  const difference = differenceOf(base);
  const since = liquidation.reviewed_at ?? liquidation.updated_at;
  if (difference !== 0 && !liquidation.cash_settlements) {
    if (difference > 0) return { ...base, where: "settle", state: "take_back", ...decide, mine: decide.mine || flagTurn, since };
    // paying more than was given needs the approver first when the whole cost is large
    const limits = rights.limits.get(row.fund_id);
    const needsApprover = limits !== undefined && ((spent ?? 0) >= limits.approval || (spent ?? 0) > limits.release) && !liquidation.reimbursement_approved_by;
    if (needsApprover) return { ...base, where: "settle", state: "pay_approval", holder: "approver", mine: approvesToo(viewer, rights, row.fund_id) || (ownerId !== viewer.id && (viewer.role === "admin" || viewer.role === "approver")) || flagTurn, since };
    return { ...base, where: "settle", state: "pay", ...decide, mine: decide.mine || flagTurn, since };
  }
  // everything is in and settled, but a flagged voucher cannot be refilled until somebody looks at it again
  if (flagged) return { ...base, where: "check", state: "check", holder: "custodian", mine: flagTurn, since: row.updated_at };
  return { ...base, where: "done", state: row.replenishment_id ? "refilling" : "done", ...nobody, since: liquidation.cash_settlements?.created_at ?? since };
}

/** Late first, then by step, and the longest waiting first inside a step. */
export function sortAdvances(rows: Advance[]): Advance[] {
  const late = (row: Advance) => (row.hoursLeft !== null && row.hoursLeft <= 0) || row.flagged;
  const step = (row: Advance) => (row.where === "past" ? STAGES.length : STAGES.indexOf(row.where));
  return [...rows].sort((a, b) => Number(late(b)) - Number(late(a)) || step(a) - step(b) || a.since.localeCompare(b.since) || a.key.localeCompare(b.key));
}

export type Filters = { stage: Where | ""; fund: string; mine: boolean; show: "" | "late" | "flagged"; q: string; from: string; to: string };
const day = /^\d{4}-\d{2}-\d{2}$/;
const uuid = /^[0-9a-f-]{36}$/i;
export function readFilters(params: Record<string, string | string[] | undefined>): Filters {
  const one = (key: string) => { const value = params[key]; return (Array.isArray(value) ? value[0] : value) ?? ""; };
  const stage = one("stage");
  const show = one("show");
  return {
    stage: stage === "past" || (STAGES as readonly string[]).includes(stage) ? (stage as Where) : "",
    fund: uuid.test(one("fund")) ? one("fund") : "",
    mine: one("mine") === "1",
    show: show === "late" || show === "flagged" ? show : "",
    q: one("q").trim().slice(0, 100),
    from: day.test(one("from")) ? one("from") : "",
    to: day.test(one("to")) ? one("to") : "",
  };
}
export const isSearch = (filters: Filters) => Boolean(filters.q || filters.from || filters.to);
export function advancesHref(filters: Partial<Filters>, extra: Record<string, string> = {}): string {
  const query = new URLSearchParams();
  for (const key of ["stage", "fund", "show", "q", "from", "to"] as const) if (filters[key]) query.set(key, filters[key]);
  if (filters.mine) query.set("mine", "1");
  for (const [key, value] of Object.entries(extra)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `/advances?${text}` : "/advances";
}

/** Everything but the step: the tiles count what is left after this. */
export function matches(row: Advance, filters: Filters): boolean {
  if (filters.fund && row.fundId !== filters.fund) return false;
  if (filters.mine && !row.own) return false;
  if (filters.show === "late" && !(row.hoursLeft !== null && row.hoursLeft <= 0)) return false;
  if (filters.show === "flagged" && !row.flagged) return false;
  if ((filters.from && row.date < filters.from) || (filters.to && row.date > filters.to)) return false;
  if (!filters.q) return true;
  const words = filters.q.toLowerCase();
  return [row.ref, row.requestNo, row.previousRef, row.person, row.what, row.fund].some((text) => text?.toLowerCase().includes(words));
}

/** The page of the step it is at, or the nearest one this person may open. */
export function advanceHref(row: Advance, role: Role): string {
  const request = row.requestId ? `/requests/${row.requestId}` : null;
  const voucher = row.voucherId && canAccessRoute(role, "/vouchers") ? `/vouchers/${row.voucherId}` : null;
  const receipts = row.liquidationId ? `/liquidations/${row.liquidationId}` : null;
  const order =
    row.where === "asked" ? [request]
    : row.where === "ready" ? [voucher, request]
    : row.flagged ? [voucher, receipts, request]
    : row.where === "out" ? (row.mine ? [receipts, row.own ? request : null, voucher, request] : [voucher, receipts, request])
    : row.state === "unused" ? [voucher, request]
    : [receipts, voucher, request];
  return order.find((href) => href !== null) ?? "/advances";
}

/** What waits for this person at each step: the counts on Home. */
export function advanceWork(rows: Advance[]) {
  const mine = rows.filter((row) => row.mine);
  const count = (test: (row: Advance) => boolean) => mine.filter((row) => !row.flagged && test(row)).length;
  const settle = mine.filter((row) => row.where === "settle" && !row.flagged && row.state !== "pay_approval");
  const sum = (list: Advance[], amount: (row: Advance) => number) => list.reduce((total, row) => total + cents(amount(row)), 0) / 100;
  return {
    requests: count((row) => row.state === "asked"),
    largeRequests: count((row) => row.state === "large"),
    toRelease: count((row) => row.state === "ready"),
    vouchersToApprove: count((row) => row.state === "voucher_approval"),
    receipts: count((row) => row.state === "check"),
    extraToApprove: count((row) => row.state === "pay_approval"),
    settlements: {
      count: settle.length,
      takeBack: sum(settle.filter((row) => row.state !== "pay"), (row) => (row.state === "unused" ? row.amount : differenceOf(row))),
      payOut: sum(settle.filter((row) => row.state === "pay"), (row) => -differenceOf(row)),
    },
    flagged: mine.filter((row) => row.flagged).length,
    total: mine.length,
  };
}

// The five lists this page replaced. Links in old messages, emails and Telegram still open the right part of it.
const OLD: Record<string, Partial<Record<string, Partial<Filters>>>> = {
  "/requests": { submitted: { stage: "asked" }, awaiting_approver: { stage: "asked" }, approved: { stage: "ready" }, rejected: { stage: "past" }, cancelled: { stage: "past" } },
  "/vouchers": { draft: { stage: "ready" }, submitted: { stage: "ready" }, released: { stage: "out" }, rejected: { show: "flagged" }, closed: { stage: "past" }, void: { stage: "past" } },
  "/liquidations": { draft: { stage: "out" }, flagged: { stage: "out" }, submitted: { stage: "check" }, approved: { stage: "done" } },
  "/settlements": {},
  "/monitor": {},
};
export const OLD_LISTS = Object.keys(OLD);
export function fromOldList(path: string, params: Record<string, string | string[] | undefined>): string {
  const status = Array.isArray(params.status) ? params.status[0] : params.status;
  const kept = readFilters({ q: params.q, from: params.from, to: params.to, mine: params.mine });
  return advancesHref({ ...kept, ...(path === "/settlements" ? { stage: "settle" as const } : (status && OLD[path]?.[status]) || {}) });
}
