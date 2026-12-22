import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
const dispatch = vi.fn();
let sheetLedger = false;
let workbooks: { id: string; custodian_id: string | null }[] = [{ id: "dryve", custodian_id: "user-1" }];

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () =>
            table === "replenishments"
              ? { data: { fund_id: "fund-1", requested_by: "user-1" }, error: null }
              : { data: { sheet_ledger: sheetLedger }, error: null },
          eq: () => ({ order: async () => ({ data: workbooks, error: null }) }),
        }),
      }),
      update: () => ({ eq: () => ({ neq: async () => ({ error: null }) }) }),
    }),
    rpc,
  }),
}));
vi.mock("@/lib/grokbot/delivery", () => ({
  dispatchGrokbot: dispatch,
  grokbotCallbackToken: () => "token",
  retryGrokbotOperation: vi.fn(),
}));

describe("the sheet marker after a replenishment", () => {
  beforeEach(() => {
    rpc.mockReset();
    dispatch.mockReset();
    rpc.mockResolvedValue({ data: "operation", error: null });
    workbooks = [{ id: "dryve", custodian_id: "user-1" }];
  });

  it("is never queued for a database-only fund (it must not fall back to another fund's sheet)", async () => {
    sheetLedger = false;
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover("replenishment-1");
    expect(rpc).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("is still queued for a fund that writes to a sheet", async () => {
    sheetLedger = true;
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover("replenishment-1");
    expect(rpc).toHaveBeenCalledWith("queue_grokbot_replenishment", expect.objectContaining({ p_id: "replenishment-1" }));
    expect(dispatch).toHaveBeenCalled();
  });

  it("uses the fund's workbook when an administrator, not its custodian, prepared the replenishment", async () => {
    sheetLedger = true;
    workbooks = [{ id: "buying", custodian_id: "someone-else" }];
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover("replenishment-1");
    expect(rpc).toHaveBeenCalledWith("queue_grokbot_replenishment", expect.objectContaining({ p_id: "replenishment-1", p_book: "buying", p_new_tab: true }));
  });

  it("prefers the preparer's own workbook when the fund has more than one", async () => {
    sheetLedger = true;
    workbooks = [{ id: "buying", custodian_id: "someone-else" }, { id: "dryve", custodian_id: "user-1" }];
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover("replenishment-1");
    expect(rpc).toHaveBeenCalledWith("queue_grokbot_replenishment", expect.objectContaining({ p_book: "dryve" }));
  });

  it("queues nothing, and does not fall back to the Buying sheet, when the fund has no workbook switched on", async () => {
    sheetLedger = true;
    workbooks = [];
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover("replenishment-1");
    expect(rpc).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });
});
