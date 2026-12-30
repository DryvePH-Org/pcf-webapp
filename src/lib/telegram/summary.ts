import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { manilaHour } from "@/lib/quiet-hours";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";

import { sendMessage, telegramConfigured } from "./api";
import { esc } from "./approval-flow";

const db = () => createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;

export type FundCounts = {
  fund: string;
  largeRequests: number;
  toReview: number;
  cashOut: number;
  flagged: number;
  replenishments: number;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// What the approver reads each morning and with /funds: per fund, only the lines that are not zero.
export function summaryText(funds: FundCounts[], heading: string): string | null {
  const blocks = funds
    .map((f) => {
      const lines = [
        f.largeRequests && `• ${plural(f.largeRequests, "large request", "large requests")} to approve`,
        f.replenishments && `• ${plural(f.replenishments, "replenishment", "replenishments")} to approve`,
        f.toReview && `• ${plural(f.toReview, "finished advance", "finished advances")} to review`,
        f.flagged && `• ${plural(f.flagged, "flagged advance", "flagged advances")} being fixed`,
        f.cashOut && `• ${plural(f.cashOut, "advance", "advances")} still out (receipts not in yet)`,
      ].filter(Boolean);
      return lines.length ? `<b>${esc(f.fund)}</b>\n${lines.join("\n")}` : null;
    })
    .filter(Boolean);
  if (!blocks.length) return null;
  return `📊 <b>${esc(heading)}</b>\n\n${blocks.join("\n\n")}`;
}

// The funds this person approves for: their assigned funds (or the ones a custodian holds and approves too), every fund for an administrator, or every fund without
// an assigned approver for an approver with no assignment.
type ApprovedFund = { id: string; name: string; decisionsOnly?: boolean };
async function fundsOf(profileId: string): Promise<ApprovedFund[]> {
  const { data: person } = await db().from("profiles").select("role, is_active").eq("id", profileId).maybeSingle();
  if (!person?.is_active || !["approver", "admin", "custodian"].includes(String(person.role))) return [];
  const { data: funds } = await db().from("funds").select("id, name, is_active").order("name");
  const active = (funds ?? []).filter((fund) => fund.is_active !== false);
  if (person.role === "admin") return active;
  const { data: held } = await db().from("fund_custodians").select("fund_id, custodian_id").eq("is_approver", true);
  if (person.role === "custodian") {
    const theirs = new Set((held ?? []).filter((row) => row.custodian_id === profileId).map((row) => row.fund_id));
    // what they released themselves needs no second look from them
    return active.filter((fund) => theirs.has(fund.id)).map((fund) => ({ ...fund, decisionsOnly: true }));
  }
  const { data: assigned } = await db().from("fund_approvers").select("fund_id, approver_id");
  const mine = new Set((assigned ?? []).filter((row) => row.approver_id === profileId).map((row) => row.fund_id));
  const withApprover = new Set([...(assigned ?? []), ...(held ?? [])].map((row) => row.fund_id));
  return active.filter((fund) => mine.has(fund.id) || !withApprover.has(fund.id));
}

async function countsFor(funds: ApprovedFund[]): Promise<FundCounts[]> {
  if (!funds.length) return [];
  const ids = funds.map((fund) => fund.id);
  const [requests, vouchers, replenishments] = await Promise.all([
    db().from("budget_requests").select("fund_id").eq("status", "awaiting_approver").in("fund_id", ids),
    db().from("vouchers").select("id, fund_id, status").in("status", ["released", "rejected"]).in("fund_id", ids),
    db().from("replenishments").select("fund_id").eq("status", "accounting_approved").in("fund_id", ids),
  ]);
  const released = (vouchers.data ?? []).filter((v) => v.status === "released").map((v) => v.id);
  const liquidated = new Set<string>();
  if (released.length) {
    const { data } = await db().from("liquidations").select("voucher_id").eq("status", "approved").in("voucher_id", released);
    for (const row of data ?? []) liquidated.add(row.voucher_id);
  }
  return funds.map((fund) => {
    const mine = (vouchers.data ?? []).filter((v) => v.fund_id === fund.id);
    return {
      fund: fund.name,
      largeRequests: (requests.data ?? []).filter((r) => r.fund_id === fund.id).length,
      toReview: fund.decisionsOnly ? 0 : mine.filter((v) => v.status === "released" && liquidated.has(v.id)).length,
      cashOut: mine.filter((v) => v.status === "released" && !liquidated.has(v.id)).length,
      flagged: mine.filter((v) => v.status === "rejected").length,
      replenishments: (replenishments.data ?? []).filter((r) => r.fund_id === fund.id).length,
    };
  });
}

// The /funds command.
export async function approverSummary(profileId: string): Promise<string | null> {
  const funds = await fundsOf(profileId);
  if (!funds.length) return null;
  return summaryText(await countsFor(funds), "What is waiting now") ?? "✅ Nothing is waiting for you right now.";
}

const manilaDay = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(now);

// Once a day from 8 am Manila: every approver and administrator with Telegram gets their summary. The run is recorded
// first, so the minute-by-minute scheduler sends it once.
export async function sendDailyApproverSummary(now = new Date()) {
  if (!telegramConfigured() || manilaHour(now) < 8 || manilaHour(now) >= 21) return { sent: 0 };
  const claimed = await db().from("scheduled_runs").insert({ job: "approver-summary", run_on: manilaDay(now) }).select("job");
  if (claimed.error || !claimed.data?.length) return { sent: 0 };
  const [{ data: people }, { data: held }] = await Promise.all([
    db().from("profiles").select("id").in("role", ["approver", "admin"]).eq("is_active", true),
    db().from("fund_custodians").select("custodian_id").eq("is_approver", true),
  ]);
  const ids = [...new Set([...(people ?? []).map((person) => person.id), ...(held ?? []).map((row) => row.custodian_id)])];
  if (!ids.length) return { sent: 0 };
  const { data: links } = await db().from("telegram_links").select("profile_id, chat_id").in("profile_id", ids);
  let sent = 0;
  for (const link of links ?? []) {
    try {
      const funds = await fundsOf(link.profile_id);
      const text = summaryText(await countsFor(funds), "Good morning. Your daily summary");
      if (!text) continue;
      await sendMessage(Number(link.chat_id), text);
      sent++;
    } catch (error) {
      console.error("daily summary failed", error instanceof Error ? error.message : "unknown error");
    }
  }
  return { sent };
}
