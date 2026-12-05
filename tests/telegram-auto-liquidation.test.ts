import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Deps, Markup } from "@/lib/telegram/flow";
import {
  assignGroupCaption,
  autoFileLiquidations,
  captionParts,
  handleUndo,
  type LiqDeps,
  type LiqDraft,
  type LiqLine,
} from "@/lib/telegram/liquidation-flow";

const PERSON = { id: "11111111-0000-4000-8000-000000000001", name: "Maria Santos" };
const LIQ = "eeeeeeee-0000-4000-8000-000000000001";
const line = (over: Partial<LiqLine>): LiqLine => ({ id: "l1", particulars: "", amount: null, receipt_path: "p/l1.jpg", read_amount: null, reading: false, extra_photos: [], ...over });

describe("an album caption", () => {
  it("splits on commas and new lines, but not inside a number", () => {
    expect(captionParts("gas 450, hose 1,250, bolt 120")).toEqual([
      { particulars: "gas", amount: 450 },
      { particulars: "hose", amount: 1250 },
      { particulars: "bolt", amount: 120 },
    ]);
    expect(captionParts("gasolina 450\npamasahe 120")).toHaveLength(2);
  });

  it("gives part 1 to the first photo, part 2 to the second, in the order they were sent", () => {
    const lines = [line({ id: "b", message_id: 12 }), line({ id: "a", message_id: 11 }), line({ id: "c", message_id: 13 })];
    expect(assignGroupCaption("gas 450, hose 300, bolt 120", 11, lines)).toEqual([
      { id: "a", particulars: "gas", amount: 450 },
      { id: "b", particulars: "hose", amount: 300 },
      { id: "c", particulars: "bolt", amount: 120 },
    ]);
  });

  it("with one part, fills only the photo that carried it, and never types over what is there", () => {
    const lines = [line({ id: "a", message_id: 11 }), line({ id: "b", message_id: 12, particulars: "typed", amount: 99 })];
    expect(assignGroupCaption("pagkain 300", 12, lines)).toEqual([]);
    expect(assignGroupCaption("pagkain 300", 11, lines)).toEqual([{ id: "a", particulars: "pagkain", amount: 300 }]);
  });
});

function world(start: { lines: LiqLine[]; department?: string; read?: string; undoFails?: string }) {
  const draft: LiqDraft = {
    id: "dddddddd-0000-4000-8000-000000000001", chat_id: 77, profile_id: PERSON.id, voucher_id: "v1", liquidation_id: LIQ,
    department: start.department ?? "Operations", status: "draft", edit_line: null, message_id: 5, pending_file: null, pending_caption: null,
  };
  const state = { lines: start.lines, sent: [] as { text: string; markup?: Markup }[], edits: [] as string[], submitted: 0, filed: 0, asked: 0, reads: 0, undone: [] as string[], draft };
  const auto: NonNullable<LiqDeps["auto"]> = {
    touch: async () => undefined,
    joinGroup: async () => true,
    saveGroupCaption: async () => undefined,
    groups: async () => [],
    due: async () => (state.filed || state.asked ? [] : [state.draft]),
    readStored: async () => (state.reads++, start.read ?? ""),
    markFiled: async () => void state.filed++,
    markAsked: async () => void state.asked++,
    undo: async (_p, id) => {
      if (start.undoFails) throw new Error(start.undoFails);
      state.undone.push(id);
    },
  };
  const deps = {
    store: { profileOf: async () => PERSON } as unknown as Deps["store"],
    tg: {
      send: async (_c: number, text: string, markup?: Markup) => (state.sent.push({ text, markup }), 9),
      edit: async (_c: number, _m: number, text: string) => void state.edits.push(text),
      answer: async () => undefined,
      voice: async () => new Blob(),
    },
    limit: async () => true,
    afterLiquidation: () => undefined,
    liq: {
      auto,
      files: {} as LiqDeps["files"],
      store: {
        lines: async () => state.lines,
        updateLine: async (id: string, patch: Partial<LiqLine>) => void Object.assign(state.lines.find((l) => l.id === id)!, patch),
        setRead: async (id: string, amount: number | null) => {
          const l = state.lines.find((x) => x.id === id)!;
          l.read_amount = amount;
          if (amount && !l.amount) l.amount = amount;
        },
        updateDraft: async (_id: string, patch: Partial<LiqDraft>) => Object.assign(state.draft, patch),
        outstanding: async () => [{ voucher_id: "v1", pcv_number: "B-0052", fund_name: "Buying PCF", amount: 1000, overdue: false, elsewhere: false }],
        claimSubmit: async () => true,
        releaseSubmit: async () => undefined,
        submit: async () => void state.submitted++,
        openDraft: async () => state.draft,
      } as unknown as LiqDeps["store"],
    },
  } as unknown as Deps;
  return { deps, state };
}

describe("filing by itself after the last photo", () => {
  it("files a complete liquidation and offers Undo", async () => {
    const { deps, state } = world({ lines: [line({ particulars: "gas", amount: 450 }), line({ id: "l2", particulars: "hose", amount: 300 })] });
    expect(await autoFileLiquidations(deps)).toEqual({ filed: 1, asked: 0 });
    expect(state.submitted).toBe(1);
    expect(state.filed).toBe(1);
    const summary = state.sent.at(-1)!;
    expect(summary.text).toContain("Na-file na");
    expect(summary.text).toContain("₱750.00");
    expect(summary.text).toContain("Isauli sa custodian: ₱250.00");
    expect(summary.markup?.inline_keyboard[0][0]).toEqual({ text: "↩️ Undo", callback_data: `lu:${LIQ}` });
  });

  it("reads a missing amount from the photo before filing", async () => {
    const { deps, state } = world({ lines: [line({ particulars: "gas" })], read: "450.00" });
    expect(await autoFileLiquidations(deps)).toEqual({ filed: 1, asked: 0 });
    expect(state.reads).toBe(1);
    expect(state.lines[0].amount).toBe(450);
  });

  it("asks once for what is still missing instead of filing", async () => {
    const { deps, state } = world({ lines: [line({ particulars: "gas", amount: 450 }), line({ id: "l2", amount: 300 })] });
    expect(await autoFileLiquidations(deps)).toEqual({ filed: 0, asked: 1 });
    expect(state.submitted).toBe(0);
    expect(state.draft.status).toBe("editing_particulars");
    expect(state.draft.edit_line).toBe("l2");
    expect(state.sent.at(-1)!.text).toContain("resibo #2");
    // it does not ask again on the next run
    expect(await autoFileLiquidations(deps)).toEqual({ filed: 0, asked: 0 });
  });

  it("waits while a photo is still being read", async () => {
    const { deps, state } = world({ lines: [line({ particulars: "gas", reading: true })] });
    expect(await autoFileLiquidations(deps)).toEqual({ filed: 0, asked: 0 });
    expect(state.sent).toEqual([]);
  });
});

describe("Undo", () => {
  const press = { id: "q", data: `lu:${LIQ}`, message: { message_id: 9, chat: { id: 77 } } };

  it("brings the liquidation back to the chat", async () => {
    const { deps, state } = world({ lines: [line({ particulars: "gas", amount: 450 })] });
    await handleUndo(deps, PERSON, press);
    expect(state.undone).toEqual([LIQ]);
    expect(state.edits[0]).toContain("Binawi");
    expect(state.sent.at(-1)!.text).toContain("Liquidation mo");
  });

  it("says why when it is too late", async () => {
    const { deps, state } = world({ lines: [], undoFails: "Lampas na sa 10 minuto." });
    await handleUndo(deps, PERSON, press);
    expect(state.sent.at(-1)!.text).toContain("Lampas na sa 10 minuto");
  });
});
