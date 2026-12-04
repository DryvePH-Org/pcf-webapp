import { describe, expect, it } from "vitest";

import {
  approvalButtons,
  approvalWords,
  endReviewText,
  handleApprovalCallback,
  handlePendingReason,
  isApprovalCallback,
  replenishmentText,
  requestText,
  type ApprovalCard,
  type ApprovalDeps,
  type ApprovalKind,
  type ReplenishmentCard,
} from "@/lib/telegram/approval-flow";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const APPROVER = "11111111-0000-4000-8000-000000000001";
const CHAT = 2002;

function world(kind: ApprovalKind = "replenishment", open = true, decideFails?: string) {
  const card: ApprovalCard = { kind, id: ID, ref: kind === "voucher" ? "B-0052" : kind === "request" ? "BR-5F2A" : "REP-2026-0018", open };
  const state = {
    sent: [] as string[],
    edits: [] as string[],
    answers: [] as (string | undefined)[],
    decisions: [] as { kind: ApprovalKind; profileId: string; approve: boolean; note: string | null }[],
    after: [] as boolean[],
    pending: null as { profileId: string; kind: ApprovalKind; target: string } | null,
  };
  const tg = {
    send: async (_chat: number, text: string) => (state.sent.push(text), 1),
    edit: async (_chat: number, _id: number, text: string) => void state.edits.push(text),
    answer: async (_id: string, text?: string) => void state.answers.push(text),
  };
  const deps: ApprovalDeps = {
    card: async (k, id) => (k === kind && id === ID ? card : null),
    decide: async (k, profileId, _id, approve, note) => {
      if (decideFails) throw new Error(decideFails);
      state.decisions.push({ kind: k, profileId, approve, note });
      card.open = false;
    },
    afterDecision: async (_k, _id, _profile, approve) => void state.after.push(approve),
    setPendingReason: async (_chat, profileId, k, target) => void (state.pending = { profileId, kind: k, target }),
    takePendingReason: async () => {
      const pending = state.pending;
      state.pending = null;
      return pending;
    },
    appUrl: "https://pcf.example.ph",
  };
  return { tg, deps, state };
}

const press = (data: string) => ({ id: "q1", data, message: { message_id: 55, chat: { id: CHAT } } });

describe("Telegram approval messages", () => {
  const rep: ReplenishmentCard = { id: ID, ref: "REP-2026-0018", fund: "DRYVE PCF", total: 40466, vouchers: 37, status: "accounting_approved", dueAt: new Date(Date.UTC(2026, 11, 6, 2)) };

  it("show a replenishment's amount, vouchers and time left, or how late it is", () => {
    const text = replenishmentText(rep, new Date(Date.UTC(2026, 11, 5, 21)));
    expect(text).toContain("REP-2026-0018");
    expect(text).toContain("37 vouchers");
    expect(text).toContain("Due in 5 h");
    expect(replenishmentText(rep, new Date(Date.UTC(2026, 11, 6, 5, 10)), true)).toContain("Overdue 3 h");
  });

  it("show a large request with the limit it passes and who checked it", () => {
    const text = requestText({ ref: "BR-5F2A", fund: "Buying PCF", amount: 4500, limit: 3000, requester: "Juan", purpose: "Tires & rims", custodian: "Karen", edited: true });
    expect(text).toContain("₱4,500.00");
    expect(text).toContain("limit of ₱3,000.00");
    expect(text).toContain("Tires &amp; rims");
    expect(text).toContain("Checked by Karen (they changed the request)");
  });

  it("show a finished advance with what was spent and what to return", () => {
    const text = endReviewText({ ref: "B-0052", fund: "Buying PCF", payee: "Juan", advance: 1000, spent: 870, receipts: 3, purpose: "Gas" });
    expect(text).toContain("spent ₱870.00, return ₱130.00 · 3 receipts");
    expect(endReviewText({ ref: "B-1", fund: "F", payee: "P", advance: 500, spent: 650, receipts: 1, purpose: "x" })).toContain("reimburse ₱150.00 · 1 receipt");
  });

  it("carry Approve, Reject or Flag, and Open to the right page", () => {
    const [ok, no, open] = approvalButtons("voucher", ID, "https://pcf.example.ph").inline_keyboard[0];
    expect(ok).toEqual({ text: "✅ Approve", callback_data: `vr:ok:${ID}` });
    expect(no).toEqual({ text: "🚩 Flag", callback_data: `vr:no:${ID}` });
    expect(open).toEqual({ text: "Open", url: `https://pcf.example.ph/vouchers/${ID}` });
    expect(approvalButtons("request", ID, "https://pcf.example.ph").inline_keyboard[0][2]).toEqual({ text: "Open", url: `https://pcf.example.ph/requests/${ID}` });
    expect(approvalButtons("replenishment", ID, "http://localhost:3000").inline_keyboard[0]).toHaveLength(2);
    expect(`rq:ok:${ID}`.length).toBeLessThanOrEqual(64);
  });

  it("are recognised by their prefix only", () => {
    expect(isApprovalCallback(`rp:ok:${ID}`)).toBe(true);
    expect(isApprovalCallback(`rq:no:${ID}`)).toBe(true);
    expect(isApprovalCallback(`vr:ok:${ID}`)).toBe(true);
    expect(isApprovalCallback("lq:submit:abc")).toBe(false);
    expect(isApprovalCallback("submit:abc")).toBe(false);
  });
});

describe("Telegram approval buttons", () => {
  it.each(["replenishment", "request", "voucher"] as const)("approve a %s from the message and run the same follow-up as the website", async (kind) => {
    const { tg, deps, state } = world(kind);
    const prefix = { replenishment: "rp", request: "rq", voucher: "vr" }[kind];
    await handleApprovalCallback(tg, deps, APPROVER, press(`${prefix}:ok:${ID}`));
    expect(state.decisions).toEqual([{ kind, profileId: APPROVER, approve: true, note: null }]);
    expect(state.edits[0]).toContain("Approved");
    expect(state.after).toEqual([true]);
  });

  it("ask for a reason on Reject, then reject with what was typed", async () => {
    const { tg, deps, state } = world("replenishment");
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:no:${ID}`));
    expect(state.decisions).toEqual([]);
    expect(state.sent.at(-1)).toContain("Why are you rejecting");
    expect(await handlePendingReason(tg, deps, CHAT, "Two receipts are missing")).toBe(true);
    expect(state.decisions).toEqual([{ kind: "replenishment", profileId: APPROVER, approve: false, note: "Two receipts are missing" }]);
    expect(state.sent.at(-1)).toBe(approvalWords.refused("replenishment", "REP-2026-0018"));
  });

  it("ask why on Flag for a finished advance", async () => {
    const { tg, deps, state } = world("voucher");
    await handleApprovalCallback(tg, deps, APPROVER, press(`vr:no:${ID}`));
    expect(state.sent.at(-1)).toContain("Why are you flagging");
    await handlePendingReason(tg, deps, CHAT, "Receipt is for another date");
    expect(state.decisions[0]).toMatchObject({ kind: "voucher", approve: false, note: "Receipt is for another date" });
    expect(state.sent.at(-1)).toContain("Flagged");
  });

  it("let /cancel stop it, and leave other messages alone when nothing waits", async () => {
    const { tg, deps, state } = world();
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:no:${ID}`));
    expect(await handlePendingReason(tg, deps, CHAT, "/cancel")).toBe(true);
    expect(state.decisions).toEqual([]);
    expect(await handlePendingReason(tg, deps, CHAT, "gas 450")).toBe(false);
  });

  it("do nothing on a second tap once it was decided", async () => {
    const { tg, deps, state } = world("request", false);
    await handleApprovalCallback(tg, deps, APPROVER, press(`rq:ok:${ID}`));
    expect(state.decisions).toEqual([]);
    expect(state.answers).toEqual([approvalWords.done]);
  });

  it("pass on the reason the rules refused, and change nothing", async () => {
    const { tg, deps, state } = world("replenishment", true, "You are not an approver of this fund");
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:ok:${ID}`));
    expect(state.sent.at(-1)).toContain("You are not an approver of this fund");
    expect(state.after).toEqual([]);
  });
});
