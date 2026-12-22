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

// After both approvals Grokbot opens a new tab in the custodian's workbook for the replenishment.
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
    // A database-only fund has no sheet and no replenishment tab. Without this, the lookup below would fall back to the
    // Buying sheet, and a replenishment of another fund would be opened there.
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
      p_new_tab: true,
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

// One tab is opened at a time per workbook, because each tab is a copy of the one before it. Replenishments approved in the
// meantime wait in sheet_rollovers without a job; the oldest one goes next.
export async function continueSheetRollovers(book: string) {
  const db = createAdminClient();
  const waiting = await db.from("sheet_rollovers").select("replenishment_id").eq("book_id", book).eq("status", "pending").order("created_at");
  if (waiting.error) throw new Error("Could not read the waiting replenishments.");
  const ids = waiting.data.map((row) => row.replenishment_id);
  if (ids.length === 0) return;
  const [started, approved] = await Promise.all([
    db.from("grokbot_operations").select("replenishment_id").in("replenishment_id", ids),
    db.from("replenishments").select("id").in("id", ids).in("status", ["approved", "closed"]),
  ]);
  if (started.error || approved.error) throw new Error("Could not read the waiting replenishments.");
  const hasJob = new Set(started.data.map((row) => row.replenishment_id));
  const live = new Set(approved.data.map((row) => row.id));
  const next = ids.find((id) => live.has(id) && !hasJob.has(id));
  if (next) await syncSheetRollover(next);
}
