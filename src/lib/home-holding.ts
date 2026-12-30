import { todayInAppTz } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";

export type Holding = { voucherId: string; ref: string; fund: string; amount: number; dueAt: string; overdue: boolean; liquidationId: string | null };

// The cash this person has out and has not sent receipts for (the earliest due first), why they may not ask for more
// yet, and whether today's reminder is for them.
export async function loadHolding(): Promise<{ items: Holding[]; block: string | null; remind: string | null }> {
  const db = await createClient();
  const [open, block] = await Promise.all([db.rpc("my_outstanding_liquidations"), db.rpc("my_request_block")]);
  if (open.error) throw new Error("Could not check outstanding liquidations.");
  if (block.error) throw new Error("Could not check whether you can request a budget.");
  const items = (open.data ?? []).flatMap((row) =>
    row.voucher_id && row.due_at
      ? [{ voucherId: row.voucher_id, ref: row.pcv_number ?? "", fund: row.fund_name ?? "", amount: Number(row.amount ?? 0), dueAt: row.due_at, overdue: Boolean(row.overdue), liquidationId: row.liquidation_id }]
      : [],
  );
  if (items.length === 0) return { items, block: block.data || null, remind: null };
  const reminders = await db.from("liquidation_reminders").select("voucher_id,recipient_id").eq("reminder_date", todayInAppTz()).in("voucher_id", items.map((item) => item.voucherId)).limit(1);
  return { items, block: block.data || null, remind: reminders.data?.[0]?.recipient_id ?? null };
}
