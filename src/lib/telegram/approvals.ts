import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { safeDbMessage } from "@/lib/db-error";
import {
  notifyReplenishmentApproved,
  notifyReplenishmentOverdue,
  notifyReplenishmentRejected,
  recipientsFor,
} from "@/lib/notifications/events";
import { recipientsByRole } from "@/lib/notifications/deliver";
import { deadlineLabel, remindersDue } from "@/lib/replenishment-deadline";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";

import { sendMessage, telegramConfigured } from "./api";
import { replenishmentButtons, replenishmentText, type ApprovalDeps, type ReplenishmentCard } from "./approval-flow";

const db = () => createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;
// a Reject waits this long for its reason; after that the next message is an ordinary one again
const REASON_WAIT_MINUTES = 30;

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

// The marker on the sheet and the usual notices, exactly as after the website's buttons.
export async function afterApproverDecision(id: string, profileId: string, approve: boolean) {
  try {
    if (approve) {
      const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
      await syncSheetRollover(id);
    }
    await (approve ? notifyReplenishmentApproved(id, profileId) : notifyReplenishmentRejected(id, profileId));
  } catch (error) {
    console.error("after the approver's decision", error instanceof Error ? error.message : "unknown error");
  }
}

export function approvalDeps(): ApprovalDeps {
  return {
    replenishment: replenishmentCard,
    decideReplenishment: async (profileId, id, approve, note) => {
      if (approve) {
        const { unencodedLiquidations, waitingMessage } = await import("@/lib/sheets/encoding");
        const waiting = await unencodedLiquidations(id);
        if (waiting.length) throw new Error(waitingMessage(waiting));
      }
      const { error } = await db().rpc("telegram_decide_replenishment", { p_user: profileId, p_id: id, p_approve: approve, p_note: note });
      if (error) throw new Error(safeDbMessage(error));
    },
    afterDecision: afterApproverDecision,
    setPendingReason: async (chatId, profileId, id) => {
      const { error } = await db()
        .from("telegram_pending_reasons")
        .upsert({ chat_id: chatId, profile_id: profileId, kind: "replenishment", target: id, created_at: new Date().toISOString() });
      if (error) throw error;
    },
    takePendingReason: async (chatId) => {
      const { data } = await db().from("telegram_pending_reasons").delete().eq("chat_id", chatId).select("profile_id, target, created_at");
      const row = data?.[0];
      if (!row || Date.now() - new Date(row.created_at).getTime() > REASON_WAIT_MINUTES * 60000) return null;
      return { profileId: row.profile_id, target: row.target };
    },
    appUrl: process.env.APP_URL ?? null,
  };
}

async function chatsOf(profileIds: string[]): Promise<number[]> {
  if (!profileIds.length) return [];
  const { data } = await db().from("telegram_links").select("chat_id").in("profile_id", profileIds);
  return (data ?? []).map((row) => Number(row.chat_id));
}

// Best effort, like every Telegram notice: a person without Telegram still has the bell and email.
async function sendToApprovers(id: string, overdue: boolean) {
  if (!telegramConfigured()) return;
  const card = await replenishmentCard(id);
  if (!card || card.status !== "accounting_approved") return;
  const people = await recipientsFor("needs_approval", card.fundId, [], [card.requestedBy, card.reviewedBy].filter((x): x is string => Boolean(x)));
  const text = replenishmentText(card, new Date(), overdue);
  const markup = replenishmentButtons(card.id, process.env.APP_URL ?? null);
  for (const chat of await chatsOf(people.map((person) => person.id).filter((x): x is string => Boolean(x)))) {
    try {
      await sendMessage(chat, text, markup);
    } catch (error) {
      console.error("telegram approval message failed", error instanceof Error ? error.message : "unknown error");
    }
  }
}

// Accounting just approved: the approver gets the buttons straight away.
export async function askApproversOnTelegram(id: string) {
  try {
    await sendToApprovers(id, false);
  } catch (error) {
    console.error("telegram approval request failed", error instanceof Error ? error.message : "unknown error");
  }
}

async function tellAdminsOnTelegram(id: string, late: string) {
  if (!telegramConfigured()) return;
  const card = await replenishmentCard(id);
  if (!card) return;
  const admins = await recipientsByRole(["admin"]);
  const text = `⚠️ <b>${late} · ${card.ref}</b>\n\n${card.fund} · waiting 48 hours for the approver since Accounting approved it. Please follow up.`;
  const open = process.env.APP_URL?.startsWith("https://") ? { inline_keyboard: [[{ text: "Open", url: `${process.env.APP_URL.replace(/\/$/, "")}/replenishments/${id}` }]] } : undefined;
  for (const chat of await chatsOf(admins.map((person) => person.id).filter((x): x is string => Boolean(x)))) {
    await sendMessage(chat, text, open).catch(() => undefined);
  }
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
      await sendToApprovers(row.id, true).catch(() => undefined);
      await notifyReplenishmentOverdue(row.id, "approver", late).catch(() => undefined);
      sent++;
    }
    if (due.admin) {
      await db().from("replenishment_nudges").insert({ replenishment_id: row.id, kind: "admin" });
      await tellAdminsOnTelegram(row.id, late).catch(() => undefined);
      await notifyReplenishmentOverdue(row.id, "admin", late).catch(() => undefined);
      sent++;
    }
  }
  return { waiting: waiting?.length ?? 0, sent };
}
