import type { SupabaseClient } from "@supabase/supabase-js";

import type { WorkflowDatabase } from "@/lib/workflow";
import { sheetsAdmin } from "@/lib/sheets/database";
import type { SheetTab } from "@/lib/sheets/types";
import { ask } from "@/lib/together";

import { buildMoneyTrail, markersAheadOfApp, type MoneyTrail } from "./money-trail";

// The money trail for each fund the viewer already sees on the dashboard. It reads the
// individual vouchers, liquidations and settlements with the server's own access, so
// callers must pass only fund ids the viewer may see. The cash counted is the same as
// fund_balance_v: released vouchers that are not yet closed by a replenishment.
// The amount may still be on its way: only the sum at the end needs it.
export async function loadMoneyTrails(funds: { id: string; amount: number | Promise<number> }[]) {
  const trails = new Map<string, MoneyTrail>();
  if (funds.length === 0) return trails;
  const db = sheetsAdmin();
  const fundIds = funds.map((fund) => fund.id);

  const typed = db as unknown as SupabaseClient<WorkflowDatabase>;
  // the sheets of the funds, and the replenishments whose green marker is in the sheet while the app has not added their cash
  const sheets = ask(loadMarked(fundIds));
  const [vouchers, pending] = await Promise.all([
    db
      .from("vouchers")
      .select("id, fund_id, pcv_number, payee, amount")
      .in("fund_id", fundIds)
      .not("released_at", "is", null)
      .in("status", ["released", "approved", "rejected"])
      .limit(1000),
    // Cancelled (unused) advances whose cash is not recorded back yet still count as out.
    typed.from("advance_cancellations").select("voucher_id").in("fund_id", fundIds).is("returned_on", null),
  ]);
  if (vouchers.error) throw new Error("Could not read the vouchers.");
  if (pending.error) throw new Error("Could not read the cancelled advances.");
  const pendingIds = (pending.data ?? []).map((row) => row.voucher_id);
  const cancelled = pendingIds.length
    ? await db.from("vouchers").select("id, fund_id, pcv_number, payee, amount").in("id", pendingIds)
    : { data: [], error: null };
  if (cancelled.error) throw new Error("Could not read the cancelled vouchers.");
  const allVouchers = [...(vouchers.data ?? []), ...(cancelled.data ?? [])];
  const voucherIds = allVouchers.map((row) => row.id);

  const [liquidations, settlements, { workbooks, marked }] = await Promise.all([
    voucherIds.length
      ? db.from("liquidations").select("id, voucher_id, status, total_spent").in("voucher_id", voucherIds)
      : { data: [], error: null },
    voucherIds.length
      ? db.from("cash_settlements").select("voucher_id, kind, amount").in("voucher_id", voucherIds)
      : { data: [], error: null },
    sheets,
  ]);
  if (liquidations.error || settlements.error) throw new Error("Could not read the money trail.");

  // Approved liquidations whose sheet update is still waiting or has failed.
  const approvedIds = (liquidations.data ?? []).filter((row) => row.status === "approved").map((row) => row.id);
  const jobs = approvedIds.length
    ? await db.from("sheet_jobs").select("liquidation_id, status, updated_at").in("liquidation_id", approvedIds)
    : { data: [], error: null };
  if (jobs.error) throw new Error("Could not read the sheet updates.");
  const unwritten = new Set((jobs.data ?? []).filter((row) => row.status !== "synced").map((row) => row.liquidation_id));
  // when each liquidation reached the sheet, to tell whether the app has read the sheet since
  const writtenAt = new Map((jobs.data ?? []).filter((row) => row.status === "synced").map((row) => [row.liquidation_id, row.updated_at]));
  const voucherOfLiquidation = new Map((liquidations.data ?? []).map((row) => [row.id, row.voucher_id]));
  const notInSheetVoucherIds = [...unwritten].flatMap((id) => (voucherOfLiquidation.has(id) ? [voucherOfLiquidation.get(id) as string] : []));

  for (const fund of funds) {
    const mine = allVouchers.filter((row) => row.fund_id === fund.id);
    const ids = new Set(mine.map((row) => row.id));
    const workbook = (workbooks.data ?? []).find((row) => row.fund_id === fund.id);
    const tab = workbook ? (workbook.catalog as unknown as SheetTab[]).find((entry) => entry.sheetId === workbook.active_sheet_id) : undefined;
    trails.set(
      fund.id,
      buildMoneyTrail({
        fundAmount: await fund.amount,
        vouchers: mine.map((row) => ({ id: row.id, pcv_number: row.pcv_number, payee: row.payee, amount: Number(row.amount) })),
        // A cancelled advance is worked as "nothing spent, all of it still to come back".
        liquidations: [
          ...(liquidations.data ?? [])
            .filter((row) => ids.has(row.voucher_id) && !pendingIds.includes(row.voucher_id))
            .map((row) => ({ voucher_id: row.voucher_id, status: row.status, total_spent: Number(row.total_spent) })),
          ...pendingIds.filter((id) => ids.has(id)).map((id) => ({ voucher_id: id, status: "approved", total_spent: 0 })),
        ],
        settlements: (settlements.data ?? [])
          .filter((row) => ids.has(row.voucher_id))
          .map((row) => ({ voucher_id: row.voucher_id, kind: row.kind as "return" | "reimbursement", amount: Number(row.amount) })),
        notInSheetVoucherIds: notInSheetVoucherIds.filter((id) => ids.has(id)),
        // written after the sheet was last read: its balance has not caught up yet
        notReadBackVoucherIds: [...writtenAt]
          .filter(([, at]) => !workbook?.last_synced_at || Date.parse(at) > Date.parse(workbook.last_synced_at))
          .flatMap(([liquidationId]) => {
            const voucherId = voucherOfLiquidation.get(liquidationId);
            return voucherId && ids.has(voucherId) ? [voucherId] : [];
          }),
        markedReplenishments: markersAheadOfApp((marked.data ?? []).filter((row) => row.fund_id === fund.id)),
        sheet: workbook
          ? { balance: tab?.ledger?.ledger_balance ?? null, syncedAt: workbook.last_synced_at }
          : null,
      }),
    );
  }
  return trails;
}

async function loadMarked(fundIds: string[]) {
  const db = sheetsAdmin();
  const workbooks = await db.from("sheet_workbooks").select("id, fund_id, active_sheet_id, catalog, last_synced_at").in("fund_id", fundIds).eq("enabled", true);
  if (workbooks.error) throw new Error("Could not read the money trail.");
  const books = (workbooks.data ?? []).map((row) => row.id);
  const written = books.length ? await db.from("sheet_rollovers").select("replenishment_id").in("book_id", books).eq("status", "synced") : { data: [], error: null };
  if (written.error) throw new Error("Could not read the replenishment markers.");
  const markedIds = (written.data ?? []).map((row) => row.replenishment_id);
  const marked = markedIds.length
    ? await db.from("replenishments").select("fund_id, status, total, marker_number, approver_approved_at").in("id", markedIds)
        .returns<{ fund_id: string; status: string; total: number; marker_number: number | null; approver_approved_at: string | null }[]>()
    : { data: [], error: null };
  if (marked.error) throw new Error("Could not read the replenishments.");
  return { workbooks, marked };
}
