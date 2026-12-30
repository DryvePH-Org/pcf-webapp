import type { SupabaseClient } from "@supabase/supabase-js";

import { advanceWork } from "@/lib/advances";
import { loadAdvances } from "@/lib/advances-data";
import { canPerform, type Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

// What waits for this person, counted once for the whole Home page. Each count is the same list its link opens, seen
// with the person's own access. null = this role does not do that step.
export type HomeWork = {
  requests: number | null;
  largeRequests: number | null;
  toRelease: number | null;
  receipts: number | null;
  settlements: { count: number; takeBack: number; payOut: number } | null;
  flagged: number | null;
  vouchersToApprove: number | null;
  extraToApprove: number | null;
  releasesToSee: number | null;
  replenishmentsToCheck: number | null;
  replenishmentsToApprove: number | null;
  cashToHandOver: number | null;
  /** a count could not be read: the page says so instead of showing "nothing waits" */
  failed: boolean;
};

const head = { count: "exact", head: true } as const;

export async function loadHomeWork(user: { id: string; role: Role; approvesFunds: readonly string[] }): Promise<HomeWork> {
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { id, role, approvesFunds } = user;
  // a custodian who is also the approver of a fund they hold
  const ownApprover = role === "custodian" && approvesFunds.length > 0;
  const canApprove = canPerform(role, "voucher.approve");
  const canAccounting = canPerform(role, "replenishment.review");
  let failed = false;

  const count = async (wanted: boolean, query: () => PromiseLike<{ count: number | null; error: unknown }>): Promise<number | null> => {
    if (!wanted) return null;
    const result = await query();
    if (result.error) failed = true;
    return result.error ? null : (result.count ?? 0);
  };
  // the same rows as the Cash advances page
  const advances = role === "accounting" || role === "requester" ? null : loadAdvances().then(({ rows }) => advanceWork(rows)).catch(() => { failed = true; return null; });

  const [work, releasesToSee, replenishmentsToCheck, replenishmentsToApprove, cashToHandOver] = await Promise.all([
    advances,
    count(canApprove, () => db.from("vouchers").select("id", head).eq("status", "released").neq("prepared_by", id)),
    count(canAccounting, () => db.from("replenishments").select("id", head).eq("status", "submitted")),
    count(canApprove || ownApprover, () => {
      const waiting = db.from("replenishments").select("id", head).eq("status", "accounting_approved");
      return ownApprover ? waiting.in("fund_id", [...approvesFunds]) : waiting;
    }),
    count(canAccounting, () => db.from("replenishments").select("id", head).eq("status", "approved")),
  ]);
  // the custodian's daily steps; an approver sees one only when it needs them
  const daily = (value: number | undefined) => (value === undefined || (role === "approver" && value === 0) ? null : value);
  const approver = role === "approver" || role === "admin" || ownApprover;
  return {
    requests: daily(work?.requests),
    largeRequests: approver ? (work?.largeRequests ?? null) : null,
    toRelease: daily(work?.toRelease),
    receipts: daily(work?.receipts),
    settlements: work && daily(work.settlements.count) !== null ? work.settlements : null,
    flagged: role === "approver" ? null : (work?.flagged ?? null),
    vouchersToApprove: approver ? (work?.vouchersToApprove ?? null) : null,
    extraToApprove: approver ? (work?.extraToApprove ?? null) : null,
    releasesToSee, replenishmentsToCheck, replenishmentsToApprove, cashToHandOver, failed,
  };
}
