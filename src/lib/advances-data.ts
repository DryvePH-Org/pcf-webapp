import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import {
  matches,
  pairKey,
  requestAdvance,
  sortAdvances,
  voucherAdvance,
  type Advance,
  type Filters,
  type RequestRow,
  type Rights,
  type Viewer,
  type VoucherRow,
} from "@/lib/advances";
import { storyLog, storySteps, type LogEntry, type StoryRecords, type StoryStep } from "@/lib/advance-story";
import { getCurrentUser } from "@/lib/auth";
import { canAccessRoute } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { ask } from "@/lib/together";
import { applyVoucherFilters } from "@/lib/voucher-filters";
import type { WorkflowDatabase } from "@/lib/workflow";

// Reads the advances with the person's own access. One exception: a person may not read vouchers of a fund they do not
// work in, so for their OWN advances (and only those) the voucher is read with the server's access.

type Db = SupabaseClient<WorkflowDatabase>;
const REQUEST = "id, request_no, requester_id, requester_name, fund_id, fund_name, amount, purpose, status, created_at, reviewed_by, reviewed_at, approver_at, edited_at";
const voucherColumns = (request: "" | "!inner" = "", cancellation: "" | "!inner" = "") =>
  `id, pcv_number, previous_number, payee, particulars, amount, status, fund_id, prepared_by, voucher_date, created_at, updated_at, released_at, submitted_at, replenishment_id, budget_request_id,
   budget_requests${request}(${REQUEST}),
   liquidations(id, status, owner_id, employee_name, amount_received, total_spent, updated_at, reviewed_at, reviewer_name, filed_by, reimbursement_approved_by, cash_settlements(created_at)),
   advance_cancellations${cancellation}(cancelled_at, returned_on)`;

type Answer = { data: unknown; error: { message: string } | null; count?: number | null };
const CHUNK = 1000;
// The database answers at most 1,000 rows at a time.
async function every<Row>(ask: (from: number, to: number) => PromiseLike<Answer>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += CHUNK) {
    const result = await ask(from, from + CHUNK - 1);
    if (result.error) throw new Error(result.error.message);
    const page = (result.data ?? []) as Row[];
    rows.push(...page);
    if (page.length < CHUNK) return rows;
  }
}

type Context = { user: Viewer; db: Db; admin: Db; rights: (pairs: { fund: string; owner: string | null }[]) => Promise<Rights>; funds: { id: string; name: string; active: boolean; low: boolean }[]; seesVouchers: boolean };

const loadContext = cache(async (): Promise<Context> => {
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in first.");
  const db = (await createClient()) as unknown as Db;
  const admin = createAdminClient() as unknown as Db;
  const seesVouchers = canAccessRoute(user.role, "/vouchers");
  const [funds, balances, custodians] = await Promise.all([
    seesVouchers ? db.from("funds").select("id, name, is_active, per_txn_limit, approval_threshold").order("name") : { data: [], error: null },
    seesVouchers ? db.from("fund_balance_v").select("fund_id, is_low") : { data: [], error: null },
    seesVouchers ? db.from("fund_custodians").select("fund_id, custodian_id") : { data: [], error: null },
  ]);
  if (funds.error || custodians.error) throw new Error("Could not read the funds.");
  const low = new Set((balances.data ?? []).filter((row) => row.is_low).map((row) => row.fund_id));
  const isCustodian = new Set((custodians.data ?? []).map((row) => pairKey(row.fund_id, row.custodian_id)));

  // The same questions the pages and the database ask before an approval, each asked once.
  const rights = async (pairs: { fund: string; owner: string | null }[]): Promise<Rights> => {
    const toAsk = [...new Map(pairs.flatMap(({ fund, owner }) => (owner && isCustodian.has(pairKey(fund, owner)) ? [[pairKey(fund, owner), { fund, owner }] as const] : []))).values()];
    const fundIds = [...new Set(pairs.map((pair) => pair.fund))];
    const own = [...new Set(pairs.filter((pair) => pair.owner === user.id).map((pair) => pair.fund))];
    const toApprover = new Set<string>();
    const acts = new Set<string>();
    const self = new Set<string>();
    await Promise.all([
      ...toAsk.map(async ({ fund, owner }) => { if ((await db.rpc("request_needs_fund_approver", { p_fund: fund, p_requester: owner })).data === true) toApprover.add(pairKey(fund, owner)); }),
      ...(user.role === "approver" ? fundIds.map(async (fund) => { if ((await db.rpc("approver_acts_in", { p_fund: fund })).data === true) acts.add(fund); }) : []),
      ...(user.role === "custodian" ? own.map(async (fund) => { if ((await db.rpc("self_approval_allowed", { p_fund: fund, p_user: user.id })).data === true) self.add(fund); }) : []),
    ]);
    return {
      toApprover, acts, self, alsoApprover: new Set(user.approvesFunds),
      limits: new Map((funds.data ?? []).map((fund) => [fund.id, { release: Number(fund.per_txn_limit), approval: Number(fund.approval_threshold) }])),
      fundNames: new Map((funds.data ?? []).map((fund) => [fund.id, fund.name])),
    };
  };
  return {
    user: { id: user.id, role: user.role }, db, admin, rights, seesVouchers,
    funds: (funds.data ?? []).map((fund) => ({ id: fund.id, name: fund.name, active: fund.is_active, low: low.has(fund.id) })),
  };
});

const pairsOf = (vouchers: VoucherRow[], requests: RequestRow[]) => [
  ...vouchers.map((row) => ({ fund: row.fund_id, owner: row.budget_requests?.requester_id ?? row.liquidations?.owner_id ?? (row.budget_request_id ? null : row.prepared_by) })),
  ...requests.map((row) => ({ fund: row.fund_id, owner: row.requester_id })),
];
async function build(context: Context, vouchers: VoucherRow[], requests: RequestRow[], now: Date): Promise<Advance[]> {
  const rights = await context.rights(pairsOf(vouchers, requests));
  const covered = new Set(vouchers.map((row) => row.budget_request_id));
  return [
    ...vouchers.map((row) => voucherAdvance(row, context.user, rights, now)),
    ...requests.filter((row) => !covered.has(row.id)).map((row) => requestAdvance(row, context.user, rights)),
  ];
}

export type AdvanceBook = { rows: Advance[]; funds: { id: string; name: string; low: boolean }[] };

/** Every advance that is not finished, the ones needing attention first. */
export const loadAdvances = cache(async (): Promise<AdvanceBook> => {
  const pending = ask(loadContext());
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in first.");
  const db = (await createClient()) as unknown as Db;
  const admin = createAdminClient() as unknown as Db;
  const seesVouchers = canAccessRoute(user.role, "/vouchers");
  const FINISHED = "(closed,void)";
  const open = (source: Db, own: boolean) => every<VoucherRow>((from, to) => {
    const query = source.from("vouchers").select(voucherColumns(own ? "!inner" : "")).not("status", "in", FINISHED).order("id").range(from, to);
    return (own ? query.eq("budget_requests.requester_id", user.id) : query) as unknown as PromiseLike<Answer>;
  });
  // the cash of a cancelled advance that is not back in the box yet
  const unused = (source: Db, own: boolean) => every<VoucherRow>((from, to) => {
    const query = source.from("vouchers").select(voucherColumns(own ? "!inner" : "", "!inner")).eq("status", "void").is("advance_cancellations.returned_on", null).order("id").range(from, to);
    return (own ? query.eq("budget_requests.requester_id", user.id) : query) as unknown as PromiseLike<Answer>;
  });
  // only these two may have an advance in a fund whose vouchers they cannot read
  const ownElsewhere = user.role === "requester" || user.role === "custodian";
  const [requests, ...lists] = await Promise.all([
    every<RequestRow>((from, to) => db.from("budget_requests").select(REQUEST).in("status", ["submitted", "awaiting_approver", "approved"]).order("id").range(from, to) as unknown as PromiseLike<Answer>),
    ...(seesVouchers ? [open(db, false), unused(db, false)] : []),
    ...(ownElsewhere ? [open(admin, true), unused(admin, true)] : []),
  ]);
  const context = await pending;
  const vouchers = [...new Map(lists.flat().map((row) => [row.id, row])).values()];
  const rows = await build(context, vouchers, requests, new Date());
  const present = new Set(rows.map((row) => row.fundId));
  const funds = context.funds.filter((fund) => fund.active || present.has(fund.id));
  // a requester cannot read the funds: the names come with their own advances
  return { rows: sortAdvances(rows), funds: funds.length ? funds : [...new Map(rows.map((row) => [row.fundId, { id: row.fundId, name: row.fund, low: false }])).values()].sort((a, b) => a.name.localeCompare(b.name)) };
});

export const PAST_PAGE = 20;
/** The finished ones (refilled, rejected, cancelled, void), newest first, a page at a time. */
export async function loadPast(filters: Filters, page: number, size = PAST_PAGE): Promise<{ rows: Advance[]; total: number }> {
  if (filters.show) return { rows: [], total: 0 }; // late and flagged are always open
  const context = await loadContext();
  const { user, db, admin, seesVouchers } = context;
  const need = page * size;
  const own = !seesVouchers || filters.mine;
  const words = filters.q.replace(/[,%()"\\]/g, " ").trim();
  // someone may look for the number of the request behind a voucher
  const named = /^br-?/i.test(words)
    ? ((await db.from("budget_requests").select("id").ilike("request_no", `%${words}%`).limit(50)).data ?? []).map((row) => row.id)
    : [];

  const voucherSource = own ? admin : db;
  let vouchers = voucherSource.from("vouchers").select(voucherColumns(own ? "!inner" : ""), { count: "exact" }).in("status", ["closed", "void"]);
  if (own) vouchers = vouchers.eq("budget_requests.requester_id", user.id);
  if (filters.fund) vouchers = vouchers.eq("fund_id", filters.fund);
  vouchers = applyVoucherFilters(vouchers, { q: named.length ? "" : filters.q, from: filters.from, to: filters.to });
  if (named.length) vouchers = vouchers.in("budget_request_id", named);

  // Requests that never became a voucher. The empty join leaves out those that did.
  let requests = voucherSource.from("budget_requests").select(`${REQUEST}, vouchers(id)`, { count: "exact" }).in("status", ["rejected", "cancelled"]).is("vouchers", null);
  if (own) requests = requests.eq("requester_id", user.id);
  if (filters.fund) requests = requests.eq("fund_id", filters.fund);
  if (words) requests = requests.or(`request_no.ilike.%${words}%,requester_name.ilike.%${words}%,purpose.ilike.%${words}%`);
  if (filters.from) requests = requests.gte("created_at", `${filters.from}T00:00:00+08:00`);
  if (filters.to) requests = requests.lte("created_at", `${filters.to}T23:59:59.999+08:00`);

  const [voucherRows, requestRows] = (await Promise.all([
    vouchers.order("voucher_date", { ascending: false }).order("created_at", { ascending: false }).order("id").range(0, need - 1),
    requests.order("created_at", { ascending: false }).order("id").range(0, need - 1),
  ])) as unknown as [Answer, Answer];
  if (voucherRows.error ?? requestRows.error) throw new Error((voucherRows.error ?? requestRows.error)!.message);
  const rows = await build(context, (voucherRows.data ?? []) as VoucherRow[], (requestRows.data ?? []) as RequestRow[], new Date());
  return {
    // unused cash still out is in the open list
    rows: rows.sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created) || a.key.localeCompare(b.key)).slice(need - size, need).filter((row) => row.where === "past"),
    total: (voucherRows.count ?? 0) + (requestRows.count ?? 0),
  };
}

/** Everything a search or filter shows, for the file. */
export async function loadForExport(filters: Filters, limit = 5000): Promise<Advance[]> {
  const { rows } = await loadAdvances();
  const open = filters.stage === "past" ? [] : rows.filter((row) => (!filters.stage || row.where === filters.stage) && matches(row, filters));
  const past = !filters.stage || filters.stage === "past" ? (await loadPastAll(filters, limit)) : [];
  return [...open, ...past];
}
async function loadPastAll(filters: Filters, limit: number): Promise<Advance[]> {
  const rows: Advance[] = [];
  for (let page = 1; rows.length < limit; page++) {
    const next = await loadPast(filters, page, 500);
    rows.push(...next.rows);
    if (page * 500 >= next.total) break;
  }
  return rows;
}

export type AdvanceStory = {
  advance: Advance;
  steps: StoryStep[];
  log: LogEntry[];
  /** what the receipts say, once they are sent */
  items: { id: string; particulars: string; amount: number; plate: string; photo: boolean }[];
  /** the papers this person may open */
  papers: { request: string | null; voucher: string | null; liquidation: string | null };
};
/** One advance with everything that happened to it, found from its request or its voucher. The page that asks has already
 *  checked that this person may see that record; the other records are read with the server's access for that reason. */
export async function loadAdvanceStory(here: { requestId?: string; voucherId?: string }): Promise<AdvanceStory | null> {
  const id = here.voucherId ?? here.requestId;
  if (!id) return null;
  const pending = ask(loadContext());
  const user = await getCurrentUser();
  if (!user) throw new Error("Sign in first.");
  const db = (await createClient()) as unknown as Db;
  const admin = createAdminClient() as unknown as Db;
  // a request can have had more than one voucher: the live one, or the latest if all were voided
  const found = (await admin.from("vouchers").select(`${voucherColumns()}, approved_at, approved_by, reject_reason, void_reason`).eq(here.voucherId ? "id" : "budget_request_id", id).order("created_at", { ascending: false }).limit(10)) as unknown as Answer;
  if (found.error) throw new Error(found.error.message);
  type Decided = { approved_at: string | null; approved_by: string | null; reject_reason: string | null; void_reason: string | null };
  const vouchers = (found.data ?? []) as (VoucherRow & Decided)[];
  const row = vouchers.find((one) => one.status !== "void") ?? vouchers[0] ?? null;
  const requestId = here.requestId ?? row?.budget_request_id ?? null;
  const people = row ? [...new Set([row.prepared_by, row.approved_by, row.liquidations?.filed_by].filter((one): one is string => Boolean(one)))] : [];
  const context = await pending;
  const [request, built, profiles, sent, items, settlement, readable] = await Promise.all([
    requestId ? admin.from("budget_requests").select("*").eq("id", requestId).maybeSingle() : { data: null },
    row ? build(context, [row], [], new Date()) : null,
    people.length ? admin.from("profiles").select("id, full_name").in("id", people) : { data: [] },
    row?.liquidations ? admin.from("liquidation_revisions").select("created_at, status, reviewer_name, reviewed_at, review_note").eq("liquidation_id", row.liquidations.id).order("revision") : { data: [] },
    row?.liquidations ? admin.from("liquidation_items").select("id, particulars, amount, receipt_path, sheet_details").eq("liquidation_id", row.liquidations.id).order("position") : { data: [] },
    row?.liquidations ? admin.from("cash_settlements").select("kind, amount, recorder_name, created_at, note").eq("liquidation_id", row.liquidations.id).maybeSingle() : { data: null },
    // the links only go where the person's own access reaches
    Promise.all([
      requestId ? db.from("budget_requests").select("id").eq("id", requestId).maybeSingle() : { data: null },
      row && canAccessRoute(user.role, "/vouchers") ? db.from("vouchers").select("id").eq("id", row.id).maybeSingle() : { data: null },
      row?.liquidations ? db.from("liquidations").select("id").eq("id", row.liquidations.id).maybeSingle() : { data: null },
    ]),
  ]);
  if (!row && !request.data) return null;
  const advance = (built ?? (await build(context, [], [request.data as RequestRow], new Date())))[0];
  const names = new Map((profiles.data ?? []).map((one) => [one.id, one.full_name]));
  const liquidation = row?.liquidations ?? null;
  const records: StoryRecords = {
    request: request.data as StoryRecords["request"],
    voucher: row ? {
      status: row.status, created_at: row.created_at, updated_at: row.updated_at, released_at: row.released_at, submitted_at: row.submitted_at, approved_at: row.approved_at, reject_reason: row.reject_reason, void_reason: row.void_reason,
      preparedBy: names.get(row.prepared_by) ?? null, approvedBy: row.approved_by ? (names.get(row.approved_by) ?? null) : null,
      cancelled_at: row.advance_cancellations?.cancelled_at ?? null, returned_on: row.advance_cancellations?.returned_on ?? null,
    } : null,
    liquidation: liquidation ? {
      status: liquidation.status, amount_received: Number(liquidation.amount_received), total_spent: Number(liquidation.total_spent),
      reviewer_name: liquidation.reviewer_name, reviewed_at: liquidation.reviewed_at,
      sender: liquidation.filed_by && liquidation.filed_by !== liquidation.owner_id ? (names.get(liquidation.filed_by) ?? liquidation.employee_name) : liquidation.employee_name,
      revisions: sent.data ?? [], settlement: settlement.data ? { ...settlement.data, amount: Number(settlement.data.amount) } : null,
    } : null,
  };
  const [mayRequest, mayVoucher, mayLiquidation] = readable;
  return {
    advance,
    steps: storySteps(advance, records),
    log: storyLog(records),
    items: advance.spent === null ? [] : (items.data ?? []).map((item) => ({ id: item.id, particulars: item.particulars, amount: Number(item.amount), plate: String((item.sheet_details as Record<string, unknown> | null)?.plate ?? ""), photo: Boolean(item.receipt_path) })),
    papers: {
      request: mayRequest.data ? `/requests/${requestId}` : null,
      voucher: mayVoucher.data ? `/vouchers/${row!.id}` : null,
      liquidation: mayLiquidation.data ? `/liquidations/${liquidation!.id}` : null,
    },
  };
}

/** Who has it now, by name when a fund has only one custodian or one approver. */
export const loadHolders = cache(async (): Promise<{ custodians: Map<string, string[]>; approvers: Map<string, string[]> }> => {
  const db = (await createClient()) as unknown as Db;
  const [custodians, approvers] = await Promise.all([db.rpc("list_request_funds"), db.rpc("list_fund_review_routes")]);
  return {
    custodians: new Map((custodians.data ?? []).map((row) => [row.id, row.custodian_names ?? []])),
    approvers: new Map((approvers.data ?? []).map((row) => [row.fund_id, row.approver_names ?? []])),
  };
});
