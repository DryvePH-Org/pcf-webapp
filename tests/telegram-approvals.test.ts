import { describe, expect, it } from "vitest";

import {
  approvalWords,
  handleApprovalCallback,
  handlePendingReason,
  replenishmentButtons,
  replenishmentText,
  type ApprovalDeps,
  type ReplenishmentCard,
} from "@/lib/telegram/approval-flow";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const APPROVER = "11111111-0000-4000-8000-000000000001";
const CHAT = 2002;

function world(status = "accounting_approved", decideFails?: string) {
  const card: ReplenishmentCard = { id: ID, ref: "REP-2026-0018", fund: "DRYVE PCF", total: 40466, vouchers: 37, status, dueAt: new Date(Date.UTC(2026, 11, 6, 2)) };
  const state = {
    sent: [] as string[],
    edits: [] as string[],
    answers: [] as (string | undefined)[],
    decisions: [] as { profileId: string; approve: boolean; note: string | null }[],
    after: [] as boolean[],
    pending: null as { profileId: string; target: string } | null,
  };
  const tg = {
    send: async (_chat: number, text: string) => (state.sent.push(text), 1),
    edit: async (_chat: number, _id: number, text: string) => void state.edits.push(text),
    answer: async (_id: string, text?: string) => void state.answers.push(text),
  };
  const deps: ApprovalDeps = {
    replenishment: async (id) => (id === ID ? card : null),
    decideReplenishment: async (profileId, _id, approve, note) => {
      if (decideFails) throw new Error(decideFails);
      state.decisions.push({ profileId, approve, note });
      card.status = approve ? "approved" : "rejected";
    },
    afterDecision: async (_id, _profile, approve) => void state.after.push(approve),
    setPendingReason: async (_chat, profileId, target) => void (state.pending = { profileId, target }),
    takePendingReason: async () => {
      const pending = state.pending;
      state.pending = null;
      return pending;
    },
    appUrl: "https://pcf.example.ph",
  };
  return { tg, deps, state, card };
}

const press = (data: string) => ({ id: "q1", data, message: { message_id: 55, chat: { id: CHAT } } });

describe("Telegram approval of a replenishment", () => {
  it("shows the amount, the vouchers and the time left, with Approve, Reject and Open", () => {
    const { card } = world();
    const text = replenishmentText(card, new Date(Date.UTC(2026, 11, 5, 21)));
    expect(text).toContain("REP-2026-0018");
    expect(text).toContain("37 vouchers");
    expect(text).toContain("Due in 5 h");
    const row = replenishmentButtons(ID, "https://pcf.example.ph").inline_keyboard[0];
    expect(row.map((button) => button.text)).toEqual(["✅ Approve", "❌ Reject", "Open"]);
    expect(row[2]).toEqual({ text: "Open", url: `https://pcf.example.ph/replenishments/${ID}` });
  });

  it("leaves out Open when the app has no https address", () => {
    expect(replenishmentButtons(ID, "http://localhost:3000").inline_keyboard[0]).toHaveLength(2);
  });

  it("says how late it is in a reminder", () => {
    const { card } = world();
    expect(replenishmentText(card, new Date(Date.UTC(2026, 11, 6, 5, 10)), true)).toContain("Overdue 3 h");
  });

  it("approves from the message itself and runs the same follow-up as the website", async () => {
    const { tg, deps, state } = world();
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:ok:${ID}`));
    expect(state.decisions).toEqual([{ profileId: APPROVER, approve: true, note: null }]);
    expect(state.edits).toEqual([approvalWords.approved("REP-2026-0018")]);
    expect(state.after).toEqual([true]);
  });

  it("asks for a reason on Reject, then rejects with what was typed", async () => {
    const { tg, deps, state } = world();
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:no:${ID}`));
    expect(state.decisions).toEqual([]);
    expect(state.sent.at(-1)).toContain("Why are you rejecting");
    expect(await handlePendingReason(tg, deps, CHAT, "Two receipts are missing")).toBe(true);
    expect(state.decisions).toEqual([{ profileId: APPROVER, approve: false, note: "Two receipts are missing" }]);
    expect(state.after).toEqual([false]);
  });

  it("lets /cancel stop a rejection, and leaves other messages alone when nothing waits", async () => {
    const { tg, deps, state } = world();
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:no:${ID}`));
    expect(await handlePendingReason(tg, deps, CHAT, "/cancel")).toBe(true);
    expect(state.decisions).toEqual([]);
    expect(await handlePendingReason(tg, deps, CHAT, "gas 450")).toBe(false);
  });

  it("does nothing on a second tap once it was decided", async () => {
    const { tg, deps, state } = world("approved");
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:ok:${ID}`));
    expect(state.decisions).toEqual([]);
    expect(state.answers).toEqual([approvalWords.done]);
  });

  it("passes on the reason the rules refused, and changes nothing", async () => {
    const { tg, deps, state } = world("accounting_approved", "You are not an approver of this fund");
    await handleApprovalCallback(tg, deps, APPROVER, press(`rp:ok:${ID}`));
    expect(state.sent.at(-1)).toContain("You are not an approver of this fund");
    expect(state.after).toEqual([]);
  });
});
