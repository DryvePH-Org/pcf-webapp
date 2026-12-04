import { formatPHP } from "@/lib/money";
import { deadlineLabel } from "@/lib/replenishment-deadline";

// The approver's side of the bot: a replenishment waiting for them arrives with Approve, Reject and Open. Approve
// works from the message itself; Reject asks for the reason in the chat. Every outside thing comes in through
// ApprovalDeps, so the conversation can be tested with stand-ins.

export type CallbackButton = { text: string; callback_data: string };
export type LinkButton = { text: string; url: string };
export type ApprovalMarkup = { inline_keyboard: (CallbackButton | LinkButton)[][] };

export type ReplenishmentCard = {
  id: string;
  ref: string;
  fund: string;
  total: number;
  vouchers: number;
  status: string;
  dueAt: Date | null;
};

export type ApprovalDeps = {
  replenishment(id: string): Promise<ReplenishmentCard | null>;
  // throws with the reason the rules gave (not this fund's approver, already decided, ...)
  decideReplenishment(profileId: string, id: string, approve: boolean, note: string | null): Promise<void>;
  // after the decision: the sheet marker and the usual notices
  afterDecision(id: string, profileId: string, approve: boolean): Promise<void>;
  setPendingReason(chatId: number, profileId: string, id: string): Promise<void>;
  takePendingReason(chatId: number): Promise<{ profileId: string; target: string } | null>;
  appUrl: string | null;
};

type Chat = {
  send(chatId: number, text: string, markup?: ApprovalMarkup): Promise<number>;
  edit(chatId: number, messageId: number, text: string, markup?: ApprovalMarkup): Promise<void>;
  answer(callbackId: string, text?: string): Promise<void>;
};

const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const approvalWords = {
  approved: (ref: string) => `✅ <b>Approved:</b> ${esc(ref)}\n\nAccounting can now hand over the cash.`,
  rejected: (ref: string) => `❌ <b>Rejected:</b> ${esc(ref)}\n\nThe vouchers are back with the custodian.`,
  askReason: (ref: string) => `✍️ Why are you rejecting <b>${esc(ref)}</b>?\n\nType the reason and send it. To stop, send /cancel.`,
  noReason: "Please type the reason in words.",
  done: "This replenishment was already decided.",
  missing: "This replenishment no longer exists.",
  failed: (reason: string) => `⚠️ ${esc(reason)}`,
};

export function replenishmentText(card: ReplenishmentCard, now: Date, overdue = false): string {
  const head = overdue && card.dueAt ? `⏰ <b>${deadlineLabel(card.dueAt, now)} · ${esc(card.ref)}</b>` : `🧾 <b>Replenishment to approve · ${esc(card.fund)}</b>`;
  const lines = [
    head,
    "",
    `${esc(card.ref)} · ${formatPHP(card.total)}`,
    `${card.vouchers} voucher${card.vouchers === 1 ? "" : "s"} · approved by Accounting`,
  ];
  if (card.dueAt && !overdue) lines.push(`⏳ ${deadlineLabel(card.dueAt, now)}`);
  if (overdue) lines.push("", "Accounting cannot hand over the cash until you approve.");
  return lines.join("\n");
}

export function replenishmentButtons(id: string, appUrl: string | null): ApprovalMarkup {
  const row: (CallbackButton | LinkButton)[] = [
    { text: "✅ Approve", callback_data: `rp:ok:${id}` },
    { text: "❌ Reject", callback_data: `rp:no:${id}` },
  ];
  // Telegram only opens https links from a button
  if (appUrl?.startsWith("https://")) row.push({ text: "Open", url: `${appUrl.replace(/\/$/, "")}/replenishments/${id}` });
  return { inline_keyboard: [row] };
}

export function isApprovalCallback(data: string | undefined): boolean {
  return Boolean(data?.startsWith("rp:"));
}

async function decide(tg: Chat, deps: ApprovalDeps, chatId: number, profileId: string, card: ReplenishmentCard, approve: boolean, note: string | null, messageId?: number) {
  try {
    await deps.decideReplenishment(profileId, card.id, approve, note);
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : "It could not be saved. Try again.";
    return void (await tg.send(chatId, approvalWords.failed(reason)));
  }
  const text = approve ? approvalWords.approved(card.ref) : approvalWords.rejected(card.ref);
  if (messageId) await tg.edit(chatId, messageId, text);
  else await tg.send(chatId, text);
  await deps.afterDecision(card.id, profileId, approve);
}

export async function handleApprovalCallback(
  tg: Chat,
  deps: ApprovalDeps,
  profileId: string,
  query: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } },
) {
  const chatId = query.message?.chat.id;
  const [, action, id] = (query.data ?? "").split(":");
  if (!chatId || !id || (action !== "ok" && action !== "no")) return void (await tg.answer(query.id));
  const card = await deps.replenishment(id);
  if (!card) return void (await tg.answer(query.id, approvalWords.missing));
  if (card.status !== "accounting_approved") {
    await tg.answer(query.id, approvalWords.done);
    if (query.message) await tg.edit(chatId, query.message.message_id, approvalWords.done);
    return;
  }
  await tg.answer(query.id);
  if (action === "ok") return decide(tg, deps, chatId, profileId, card, true, null, query.message?.message_id);
  await deps.setPendingReason(chatId, profileId, card.id);
  await tg.send(chatId, approvalWords.askReason(card.ref));
}

// The next text after Reject is the reason. Returns false when nothing was waiting, so the message goes elsewhere.
export async function handlePendingReason(tg: Chat, deps: ApprovalDeps, chatId: number, said: string): Promise<boolean> {
  const pending = await deps.takePendingReason(chatId);
  if (!pending) return false;
  const reason = said.trim().slice(0, 300);
  if (!reason || reason.startsWith("/")) {
    if (reason !== "/cancel") {
      await deps.setPendingReason(chatId, pending.profileId, pending.target);
      await tg.send(chatId, approvalWords.noReason);
    } else await tg.send(chatId, "OK, nothing was rejected.");
    return true;
  }
  const card = await deps.replenishment(pending.target);
  if (!card) return void (await tg.send(chatId, approvalWords.missing)), true;
  if (card.status !== "accounting_approved") return void (await tg.send(chatId, approvalWords.done)), true;
  await decide(tg, deps, chatId, pending.profileId, card, false, reason);
  return true;
}
