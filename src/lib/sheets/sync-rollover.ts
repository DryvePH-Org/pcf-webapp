import "server-only";
import { randomUUID, createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { targetForBook } from "@/lib/grokbot/targets";
import type { WorkflowDatabase } from "@/lib/workflow";
import {
  dispatchGrokbot,
  grokbotCallbackToken,
  retryGrokbotOperation,
} from "@/lib/grokbot/delivery";

// The continuous ledger of the custodian's workbook receives a marker row after both approvals.
export async function syncSheetRollover(
  replenishmentId: string,
  retry = false,
) {
  const db = createAdminClient();
  const id = randomUUID();
  try {
    // Which bot serves this replenishment: the workbook enabled for its custodian and fund.
    const replenishment = await db.from("replenishments").select("fund_id, requested_by").eq("id", replenishmentId).single();
    if (replenishment.error || !replenishment.data.requested_by) throw new Error("Could not read the replenishment.");
    // A database-only fund has no sheet and no marker. Without this, the lookup below would fall back to the
    // Buying sheet, and a replenishment of another fund would be marked there.
    const ledger = await (db as unknown as SupabaseClient<WorkflowDatabase>).from("funds").select("sheet_ledger").eq("id", replenishment.data.fund_id).single();
    if (ledger.error) throw new Error("Could not read the fund.");
    if (!ledger.data.sheet_ledger) return;
    // The workbook enabled for the fund, whoever prepared the replenishment (the preparer's own first when the fund has
    // more than one). Falling back to the Buying sheet here would mark another fund's replenishment in the wrong place.
    const workbooks = await db.from("sheet_workbooks").select("id, custodian_id").eq("fund_id", replenishment.data.fund_id).eq("enabled", true).order("name");
    if (workbooks.error) throw new Error("Could not read the workbooks.");
    const workbook = (workbooks.data ?? []).find((row) => row.custodian_id === replenishment.data.requested_by) ?? workbooks.data?.[0];
    if (!workbook) throw new Error("No workbook is switched on for this fund. Assign one in the workbook settings.");
    const book = targetForBook(workbook.id).book;
    const queued = await (db as unknown as SupabaseClient<WorkflowDatabase>).rpc("queue_grokbot_replenishment", {
      p_id: replenishmentId,
      p_operation: id,
      p_hash: createHash("sha256")
        .update(grokbotCallbackToken(id, book))
        .digest("hex"),
      p_book: book,
    });
    if (queued.error) throw new Error(queued.error.message);
    if (retry) await retryGrokbotOperation(queued.data);
    await dispatchGrokbot();
  } catch (error) {
    await db
      .from("sheet_rollovers")
      .update({
        error:
          error instanceof Error
            ? error.message
            : "Grokbot delivery is pending.",
      })
      .eq("replenishment_id", replenishmentId)
      .neq("status", "synced");
  }
}
