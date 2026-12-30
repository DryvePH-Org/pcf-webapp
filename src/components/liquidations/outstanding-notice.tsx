import { DailyLiquidationReminder } from "./daily-reminder";
import { CreateLiquidationButton } from "./create-liquidation-button";
import Link from "@/components/shared/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { todayInAppTz } from "@/lib/dates";
import { formatDateTime } from "@/lib/dates";
import { Pill } from "@/components/shared/glance";
import { cn } from "@/lib/utils";
import { getMessages } from "@/i18n/server";

export async function OutstandingLiquidationNotice() {
  const db = await createClient();
  const m = (await getMessages()).liquidation.notice;
  const lastMode = (await getCurrentUser())?.liquidationMode ?? null;
  const [result, block] = await Promise.all([db.rpc("my_outstanding_liquidations"), db.rpc("my_request_block")]);
  if (result.error)
    throw new Error("Could not check outstanding liquidations.");
  if (!result.data.length) return null;
  if (block.error) throw new Error("Could not check whether you can request a budget.");
  const reminders = await db
    .from("liquidation_reminders")
    .select("voucher_id,recipient_id")
    .eq("reminder_date", todayInAppTz())
    .in(
      "voucher_id",
      result.data
        .map((item) => item.voucher_id)
        .filter((id): id is string => Boolean(id)),
    )
    .limit(1);

  const late = result.data.some((item) => item.overdue);
  return (
    <section role={late ? "alert" : "status"} className={cn("space-y-3 rounded-[1.25rem] p-4 sm:p-5", late ? "bg-late-soft" : "bg-wait-soft")}>
      {reminders.data?.[0] && <DailyLiquidationReminder userId={reminders.data[0].recipient_id} date={todayInAppTz()}/>}
      <div className="space-y-1">
        <h2 className={cn("text-lg leading-snug font-bold tracking-tight", late ? "text-late" : "text-wait")}>{reminders.data?.length ? m.overdueToday : block.data ? m.blocked : m.due}</h2>
        <p className="text-[15px] leading-snug">{block.data || m.oneMore}</p>
      </div>
      <ul className="grid grid-cols-1 gap-2">
        {result.data.map((item) =>
          item.voucher_id && item.due_at ? (
            <li key={item.voucher_id} className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl bg-card p-3.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-[17px] leading-snug font-bold">
                  {item.liquidation_id ? <Link className="tap-link underline underline-offset-4" href={`/liquidations/${item.liquidation_id}`}>{item.pcv_number}</Link> : item.pcv_number}
                  <Pill tone={item.overdue ? "late" : "wait"}>{item.overdue ? m.overdue : m.dueBadge}</Pill>
                </p>
                <p className="text-[13px] leading-snug text-muted-foreground">{item.fund_name} · {m.dueAt(formatDateTime(item.due_at))}</p>
              </div>
              {!item.liquidation_id && <CreateLiquidationButton lastMode={lastMode} voucherId={item.voucher_id} className="max-sm:w-full" />}
            </li>
          ) : null,
        )}
      </ul>
      <p className="text-[13px] text-muted-foreground">{m.within48}</p>
    </section>
  );
}
