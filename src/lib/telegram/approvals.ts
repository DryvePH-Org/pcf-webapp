import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { safeDbMessage } from "@/lib/db-error";
import {
  notifyReplenishmentApproved,
  notifyReplenishmentOverdue,
  notifyReplenishmentRejected,
  notifyVoucherApproved,
  notifyVoucherFlagged,
  recipientsFor,
} from "@/lib/notifications/events";
import { recipientsByRole } from "@/lib/notifications/deliver";
import { notifyBudgetRequest } from "@/lib/notifications/requests";
import { deadlineLabel, remindersDue } from "@/lib/replenishment-deadline";
import { shortRef } from "@/lib/refs";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";

import { sendMessage, telegramConfigured } from "./api";
import {
  approvalButtons,
  endReviewText,
  replenishmentText,
  requestText,
  type ApprovalCard,
  type ApprovalDeps,
  type ApprovalKind,
  type ApprovalMarkup,
  type ReplenishmentCard,
} from "./approval-flow";
import { approverSummary } from "./summary";

const db = () => createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;
// a Reject waits this long for its reason; after that the next message is an ordinary one again
const REASON_WAIT_MINUTES = 30;
const appUrl = () => process.env.APP_URL ?? null;
const present = (ids: (string | null | undefined)[]) => ids.filter((id): id is string => Boolean(id));

async function replenishmentCard(id: string): Promise<(ReplenishmentCard & { fundId: string; requestedBy: string | null; reviewedBy: string | null }) | null> {
  const { data } = await db()
    .from("replenishments")
    .select("id, request_no, total, status, approver_due_at, fund_id, requested_by, reviewed_by")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const [fund, vouchers] = await Promise.all([
    db().from("funds").select("name").eq("id", data.fund_id).maybeSingle(),
    db().from("vouchers").select("id", { count: "exact", head: true }).eq("replenishment_id", id),
  ]);
  return {
    id: data.id,
    ref: data.request_no,
    fund: fund.data?.name ?? "Fund",
    total: Number(data.total),
    vouchers: vouchers.count ?? 0,
    status: String(data.status),
    dueAt: data.approver_due_at ? new Date(data.approver_due_at) : null,
    fundId: data.fund_id,
    requestedBy: data.requested_by,
    reviewedBy: data.reviewed_by,
  };
}

async function card(kind: ApprovalKind, id: string): Promise<ApprovalCard | null> {
  if (kind === "replenishment") {
    const rep = await replenishmentCard(id);
    return rep ? { kind, id, ref: rep.ref, open: rep.status === "accounting_approved" } : null;
  }
  if (kind === "request") {
    const { data } = await db().from("budget_requests").select("request_no, status").eq("id", id).maybeSingle();
    return data ? { kind, id, ref: shortRef(data.request_no), open: data.status === "awaiting_approver" } : null;
  }
  const { data } = await db().from("vouchers").select("pcv_number, status").eq("id", id).maybeSingle();
  return data ? { kind, id, ref: data.pcv_number, open: data.status === "released" } : null;
}

async function decide(kind: ApprovalKind, profileId: string, id: string, approve: boolean, note: string | null) {
  if (kind === "replenishment") {
    if (approve) {
      const { unencodedLiquidations, waitingMessage } = await import("@/lib/sheets/encoding");
      const waiting = await unencodedLiquidations(id);
      if (waiting.length) throw new Error(waitingMessage(waiting));
    }
    const { error } = await db().rpc("telegram_decide_replenishment", { p_user: profileId, p_id: id, p_approve: approve, p_note: note });
    if (error) throw new Error(safeDbMessage(error));
    return;
  }
  const { error } =
    kind === "request"
      ? await db().rpc("telegram_decide_request", { p_user: profileId, p_id: id, p_approve: approve, p_note: note })
      : await db().rpc("telegram_review_voucher", { p_user: profileId, p_id: id, p_approve: approve, p_reason: note });
  if (error) throw new Error(safeDbMessage(error));
}

// The replenishment's sheet tab and the usual notices, exactly as after the website's buttons.
export async function afterApproverDecision(kind: ApprovalKind, id: string, profileId: string, approve: boolean) {
  try {
    if (kind === "replenishment") {
      if (approve) {
        const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
        await syncSheetRollover(id);
      }
      await (approve ? notifyReplenishmentApproved(id, profileId) : notifyReplenishmentRejected(id, profileId));
    } else if (kind === "request") {
      await notifyBudgetRequest(id, "budget.reviewed", profileId);
    } else {
      await (approve ? notifyVoucherApproved(id, profileId) : notifyVoucherFlagged(id, profileId));
    }
  } catch (error) {
    console.error("after the approver's decision", error instanceof Error ? error.message : "unknown error");
  }
}

export function approvalDeps(): ApprovalDeps {
  return {
    card,
    decide,
    afterDecision: afterApproverDecision,
    setPendingReason: async (chatId, profileId, kind, id) => {
      const { error } = await db()
        .from("telegram_pending_reasons")
        .upsert({ chat_id: chatId, profile_id: profileId, kind, target: id, created_at: new Date().toISOString() });
      if (error) throw error;
    },
    takePendingReason: async (chatId) => {
      const { data } = await db().from("telegram_pending_reasons").delete().eq("chat_id", chatId).select("profile_id, kind, target, created_at");
      const row = data?.[0];
      if (!row || Date.now() - new Date(row.created_at).getTime() > REASON_WAIT_MINUTES * 60000) return null;
      return { profileId: row.profile_id, kind: row.kind, target: row.target };
    },
    summary: approverSummary,
    appUrl: appUrl(),
  };
}

async function chatsOf(profileIds: string[]): Promise<number[]> {
  if (!profileIds.length) return [];
  const { data } = await db().from("telegram_links").select("chat_id").in("profile_id", profileIds);
  return (data ?? []).map((row) => Number(row.chat_id));
}

// Best effort, like every Telegram notice: a person without Telegram still has the bell and email.
async function sendTo(profileIds: string[], text: string, markup?: ApprovalMarkup) {
  if (!telegramConfigured()) return;
  for (const chat of await chatsOf(profileIds)) {
    try {
      await sendMessage(chat, text, markup);
    } catch (error) {
      console.error("telegram approval message failed", error instanceof Error ? error.message : "unknown error");
    }
  }
}

async function guarded(label: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (error) {
    console.error(label, error instanceof Error ? error.message : "unknown error");
  }
}

async function sendReplenishmentToApprovers(id: string, overdue: boolean) {
  const rep = await replenishmentCard(id);
  if (!rep || rep.status !== "accounting_approved") return;
  const people = await recipientsFor("needs_approval", rep.fundId, [], present([rep.requestedBy, rep.reviewedBy]));
  await sendTo(present(people.map((person) => person.id)), replenishmentText(rep, new Date(), overdue), approvalButtons("replenishment", rep.id, appUrl()));
}

// Accounting just approved: the approver gets the buttons straight away.
export async function askApproversOnTelegram(id: string) {
  await guarded("telegram replenishment request failed", () => sendReplenishmentToApprovers(id, false));
}

// A request above the fund's per-transaction limit, checked by the custodian: the approver decides it here.
export async function askApproversAboutRequest(requestId: string) {
  await guarded("telegram request approval failed", async () => {
    const { data: request } = await db().from("budget_requests").select("*").eq("id", requestId).maybeSingle();
    if (!request || request.status !== "awaiting_approver") return;
    const fund = await db().from("funds").select("per_txn_limit").eq("id", request.fund_id).maybeSingle();
    const people = await recipientsFor("needs_approval", request.fund_id, [], present([request.requester_id, request.reviewed_by]));
    const text = requestText({
      ref: shortRef(request.request_no),
      fund: request.fund_name,
      amount: Number(request.amount),
      limit: Number(fund.data?.per_txn_limit ?? 0),
      requester: request.requester_name,
      purpose: request.purpose,
      custodian: request.reviewer_name,
      edited: Boolean(request.edited_at),
    });
    await sendTo(present(people.map((person) => person.id)), text, approvalButtons("request", requestId, appUrl()));
  });
}

// A liquidation was approved: the advance is finished and the approver reviews it at the end, without stopping anyone.
export async function askApproverEndReview(liquidationId: string) {
  await guarded("telegram end review failed", async () => {
    const { data: liquidation } = await db()
      .from("liquidations")
      .select("voucher_id, total_spent, amount_received, employee_name, fund_id, reviewed_by, owner_id")
      .eq("id", liquidationId)
      .maybeSingle();
    if (!liquidation) return;
    const { data: voucher } = await db()
      .from("vouchers")
      .select("id, pcv_number, status, payee, amount, particulars, fund_id, prepared_by")
      .eq("id", liquidation.voucher_id)
      .maybeSingle();
    if (!voucher || voucher.status !== "released") return;
    const [fund, lines] = await Promise.all([
      db().from("funds").select("name").eq("id", voucher.fund_id).maybeSingle(),
      db().from("liquidation_receipt_lines").select("receipt_path").eq("liquidation_id", liquidationId),
    ]);
    const receipts = (lines.data ?? []).filter((line) => line.receipt_path).length;
    const people = await recipientsFor("voucher_released", voucher.fund_id, [], present([voucher.prepared_by, liquidation.reviewed_by, liquidation.owner_id]));
    const text = endReviewText({
      ref: voucher.pcv_number,
      fund: fund.data?.name ?? "Fund",
      payee: voucher.payee,
      advance: Number(liquidation.amount_received ?? voucher.amount),
      spent: Number(liquidation.total_spent ?? 0),
      receipts,
      purpose: voucher.particulars,
    });
    await sendTo(present(people.map((person) => person.id)), text, approvalButtons("voucher", voucher.id, appUrl()));
  });
}

async function tellAdminsOnTelegram(id: string, late: string) {
  const rep = await replenishmentCard(id);
  if (!rep) return;
  const admins = await recipientsByRole(["admin"]);
  const url = appUrl();
  const open = url?.startsWith("https://") ? { inline_keyboard: [[{ text: "Open", url: `${url.replace(/\/$/, "")}/replenishments/${id}` }]] } : undefined;
  await sendTo(
    present(admins.map((person) => person.id)),
    `⚠️ <b>${late} · ${rep.ref}</b>\n\n${rep.fund} · waiting 48 hours for the approver since Accounting approved it. Please follow up.`,
    open,
  );
}

// Run by the scheduler: hourly reminders to the approver once the 24 hours pass (not at night), and one message to
// the administrators 48 hours after Accounting. Each sent reminder is logged first, so two runs never both send it.
export async function sendReplenishmentReminders(now = new Date()) {
  const { data: waiting, error } = await db()
    .from("replenishments")
    .select("id, approver_due_at")
    .eq("status", "accounting_approved")
    .lte("approver_due_at", now.toISOString());
  if (error) throw error;
  let sent = 0;
  for (const row of waiting ?? []) {
    if (!row.approver_due_at) continue;
    const { data: nudges } = await db()
      .from("replenishment_nudges")
      .select("kind, sent_at")
      .eq("replenishment_id", row.id)
      .order("sent_at", { ascending: false });
    const last = nudges?.find((nudge) => nudge.kind === "approver");
    const due = remindersDue(
      { dueAt: new Date(row.approver_due_at), lastApproverReminder: last ? new Date(last.sent_at) : null, adminTold: Boolean(nudges?.some((nudge) => nudge.kind === "admin")) },
      now,
    );
    const late = deadlineLabel(new Date(row.approver_due_at), now);
    if (due.approver) {
      await db().from("replenishment_nudges").insert({ replenishment_id: row.id, kind: "approver" });
      await guarded("telegram reminder failed", () => sendReplenishmentToApprovers(row.id, true));
      await notifyReplenishmentOverdue(row.id, "approver", late).catch(() => undefined);
      sent++;
    }
    if (due.admin) {
      await db().from("replenishment_nudges").insert({ replenishment_id: row.id, kind: "admin" });
      await guarded("telegram admin notice failed", () => tellAdminsOnTelegram(row.id, late));
      await notifyReplenishmentOverdue(row.id, "admin", late).catch(() => undefined);
      sent++;
    }
  }
  return { waiting: waiting?.length ?? 0, sent };
}
