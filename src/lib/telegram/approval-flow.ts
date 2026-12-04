import { formatPHP } from "@/lib/money";
import { deadlineLabel } from "@/lib/replenishment-deadline";

// The approver's side of the bot. Three things reach them with buttons:
//  * rp: a replenishment Accounting approved (24-hour deadline): Approve / Reject
//  * rq: a budget request above the fund's per-transaction limit: Approve / Reject
//  * vr: a finished cash advance (liquidation approved), reviewed at the end: Approve / Flag
// Approve works from the message itself; Reject and Flag ask for the reason in the chat. Every outside thing comes in
// through ApprovalDeps, so the conversation can be tested with stand-ins.

export type CallbackButton = { text: string; callback_data: string };
export type LinkButton = { text: string; url: string };
export type ApprovalMarkup = { inline_keyboard: (CallbackButton | LinkButton)[][] };

export type ApprovalKind = "replenishment" | "request" | "voucher";
const PREFIX: Record<ApprovalKind, string> = { replenishment: "rp", request: "rq", voucher: "vr" };
const KIND_OF: Record<string, ApprovalKind> = { rp: "replenishment", rq: "request", vr: "voucher" };
const PATH: Record<ApprovalKind, string> = { replenishment: "/replenishments", request: "/requests", voucher: "/vouchers" };

export type ReplenishmentCard = {
  id: string;
  ref: string;
  fund: string;
  total: number;
  vouchers: number;
  status: string;
  dueAt: Date | null;
};

// What any of the three shows and whether it can still be decided.
export type ApprovalCard = {
  kind: ApprovalKind;
  id: string;
  ref: string;
  open: boolean;
};

export type ApprovalDeps = {
  card(kind: ApprovalKind, id: string): Promise<ApprovalCard | null>;
  // throws with the reason the rules gave (not this fund's approver, already decided, ...)
  decide(kind: ApprovalKind, profileId: string, id: string, approve: boolean, note: string | null): Promise<void>;
  // after the decision: the sheet marker (replenishments) and the usual notices
  afterDecision(kind: ApprovalKind, id: string, profileId: string, approve: boolean): Promise<void>;
  setPendingReason(chatId: number, profileId: string, kind: ApprovalKind, id: string): Promise<void>;
  takePendingReason(chatId: number): Promise<{ profileId: string; kind: ApprovalKind; target: string } | null>;
  // the person's summary of what waits for them (the /funds command); null when they approve nothing
  summary?(profileId: string): Promise<string | null>;
  appUrl: string | null;
};

type Chat = {
  send(chatId: number, text: string, markup?: ApprovalMarkup): Promise<number>;
  edit(chatId: number, messageId: number, text: string, markup?: ApprovalMarkup): Promise<void>;
  answer(callbackId: string, text?: string): Promise<void>;
};

export const esc = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const approvalWords = {
  approved: (kind: ApprovalKind, ref: string) =>
    `✅ <b>Approved:</b> ${esc(ref)}\n\n${
      kind === "replenishment" ? "Accounting can now hand over the cash." : kind === "request" ? "The custodian can now release the cash." : "Thank you. Nothing else to do."
    }`,
  refused: (kind: ApprovalKind, ref: string) =>
    kind === "voucher"
      ? `🚩 <b>Flagged:</b> ${esc(ref)}\n\nThe custodian is told and it stays out of the next replenishment until it is fixed.`
      : kind === "request"
        ? `❌ <b>Rejected:</b> ${esc(ref)}\n\nThe requester and the custodian are told.`
        : `❌ <b>Rejected:</b> ${esc(ref)}\n\nThe vouchers are back with the custodian.`,
  askReason: (kind: ApprovalKind, ref: string) =>
    `✍️ Why are you ${kind === "voucher" ? "flagging" : "rejecting"} <b>${esc(ref)}</b>?\n\nType the reason and send it. To stop, send /cancel.`,
  noReason: "Please type the reason in words.",
  stopped: "OK, nothing was changed.",
  done: "This was already decided.",
  missing: "This no longer exists.",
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

export function requestText(input: { ref: string; fund: string; amount: number; limit: number; requester: string; purpose: string; custodian: string | null; edited: boolean }): string {
  return [
    `💰 <b>Large request to approve · ${esc(input.fund)}</b>`,
    "",
    `${esc(input.ref)} · ${formatPHP(input.amount)}`,
    `${esc(input.requester)}: ${esc(input.purpose)}`,
    `Above the fund's limit of ${formatPHP(input.limit)} for one release.`,
    input.custodian ? `Checked by ${esc(input.custodian)}${input.edited ? " (they changed the request)" : ""}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function endReviewText(input: { ref: string; fund: string; payee: string; advance: number; spent: number; receipts: number; purpose: string }): string {
  const difference = input.advance - input.spent;
  const settle = difference > 0 ? `return ${formatPHP(difference)}` : difference < 0 ? `reimburse ${formatPHP(-difference)}` : "nothing to settle";
  return [
    `📋 <b>To review · ${esc(input.fund)}</b>`,
    "",
    `${esc(input.ref)} · ${esc(input.payee)} · ${formatPHP(input.advance)}`,
    `📌 ${esc(input.purpose)}`,
    `Liquidated: spent ${formatPHP(input.spent)}, ${settle} · ${input.receipts} receipt${input.receipts === 1 ? "" : "s"}`,
  ].join("\n");
}

export function approvalButtons(kind: ApprovalKind, id: string, appUrl: string | null): ApprovalMarkup {
  const row: (CallbackButton | LinkButton)[] = [
    { text: "✅ Approve", callback_data: `${PREFIX[kind]}:ok:${id}` },
    { text: kind === "voucher" ? "🚩 Flag" : "❌ Reject", callback_data: `${PREFIX[kind]}:no:${id}` },
  ];
  // Telegram only opens https links from a button
  if (appUrl?.startsWith("https://")) row.push({ text: "Open", url: `${appUrl.replace(/\/$/, "")}${PATH[kind]}/${id}` });
  return { inline_keyboard: [row] };
}

export const replenishmentButtons = (id: string, appUrl: string | null) => approvalButtons("replenishment", id, appUrl);

export function isApprovalCallback(data: string | undefined): boolean {
  return Boolean(data && KIND_OF[data.split(":")[0]]);
}

async function decide(tg: Chat, deps: ApprovalDeps, chatId: number, profileId: string, card: ApprovalCard, approve: boolean, note: string | null, messageId?: number) {
  try {
    await deps.decide(card.kind, profileId, card.id, approve, note);
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : "It could not be saved. Try again.";
    return void (await tg.send(chatId, approvalWords.failed(reason)));
  }
  const text = approve ? approvalWords.approved(card.kind, card.ref) : approvalWords.refused(card.kind, card.ref);
  if (messageId) await tg.edit(chatId, messageId, text);
  else await tg.send(chatId, text);
  await deps.afterDecision(card.kind, card.id, profileId, approve);
}

export async function handleApprovalCallback(
  tg: Chat,
  deps: ApprovalDeps,
  profileId: string,
  query: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } },
) {
  const chatId = query.message?.chat.id;
  const [prefix, action, id] = (query.data ?? "").split(":");
  const kind = KIND_OF[prefix];
  if (!chatId || !kind || !id || (action !== "ok" && action !== "no")) return void (await tg.answer(query.id));
  const card = await deps.card(kind, id);
  if (!card) return void (await tg.answer(query.id, approvalWords.missing));
  if (!card.open) {
    await tg.answer(query.id, approvalWords.done);
    if (query.message) await tg.edit(chatId, query.message.message_id, approvalWords.done);
    return;
  }
  await tg.answer(query.id);
  if (action === "ok") return decide(tg, deps, chatId, profileId, card, true, null, query.message?.message_id);
  await deps.setPendingReason(chatId, profileId, kind, card.id);
  await tg.send(chatId, approvalWords.askReason(kind, card.ref));
}

// The next text after Reject or Flag is the reason. Returns false when nothing was waiting, so the message goes elsewhere.
export async function handlePendingReason(tg: Chat, deps: ApprovalDeps, chatId: number, said: string): Promise<boolean> {
  const pending = await deps.takePendingReason(chatId);
  if (!pending) return false;
  const reason = said.trim().slice(0, 300);
  if (!reason || reason.startsWith("/")) {
    if (reason.split("@")[0] === "/cancel") await tg.send(chatId, approvalWords.stopped);
    else {
      await deps.setPendingReason(chatId, pending.profileId, pending.kind, pending.target);
      await tg.send(chatId, approvalWords.noReason);
    }
    return true;
  }
  const card = await deps.card(pending.kind, pending.target);
  if (!card) return void (await tg.send(chatId, approvalWords.missing)), true;
  if (!card.open) return void (await tg.send(chatId, approvalWords.done)), true;
  await decide(tg, deps, chatId, pending.profileId, card, false, reason);
  return true;
}

