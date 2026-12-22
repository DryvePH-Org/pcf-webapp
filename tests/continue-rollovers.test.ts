import { beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rpc = vi.fn();
const rows: Record<string, unknown[]> = {};
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc,
    from: (table: string) => {
      const chain: Record<string, unknown> = {
        single: async () => (table === "funds" ? { data: { sheet_ledger: true }, error: null } : { data: { fund_id: "fund", requested_by: "user" }, error: null }),
        then: (resolve: (value: unknown) => void) => resolve({ data: rows[table] ?? [], error: null }),
      };
      for (const step of ["select", "eq", "in", "order", "update", "neq"]) chain[step] = () => chain;
      return chain;
    },
  }),
}));
vi.mock("@/lib/grokbot/delivery", () => ({ dispatchGrokbot: vi.fn(), grokbotCallbackToken: () => "token", retryGrokbotOperation: vi.fn() }));

import { continueSheetRollovers } from "@/lib/sheets/sync-rollover";

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: "operation", error: null });
  rows.sheet_workbooks = [{ id: "buying", custodian_id: "user" }];
  rows.sheet_rollovers = [{ replenishment_id: "sent-back" }, { replenishment_id: "has-a-job" }, { replenishment_id: "next" }, { replenishment_id: "later" }];
  rows.grokbot_operations = [{ replenishment_id: "has-a-job" }];
  rows.replenishments = [{ id: "has-a-job" }, { id: "next" }, { id: "later" }];
});

it("queues only the oldest approved replenishment that has no job yet", async () => {
  await continueSheetRollovers("buying");
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenCalledWith("queue_grokbot_replenishment", expect.objectContaining({ p_id: "next", p_book: "buying" }));
});

it("does nothing when none is waiting", async () => {
  rows.sheet_rollovers = [];
  await continueSheetRollovers("buying");
  expect(rpc).not.toHaveBeenCalled();
});
