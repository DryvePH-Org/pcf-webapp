import Link from "@/components/shared/link";
import { ReceiptText } from "lucide-react";

import { CashLine, GlanceCard, Lines, Nothing, Pill } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { formatPHPBig } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

const SHOWN = 20;

/** Every released voucher that is in no replenishment yet: the ready ones first, then what each of the others still needs. */
export async function ReplenishmentEligibilityPanel({ page = 1, w }: { page?: number; w: Messages["replenishments"] }) {
  const db = await createClient();
  const { data, error, count } = await db
    .from("replenishment_eligibility_v")
    .select("*", { count: "exact" })
    .is("replenishment_id", null)
    .neq("voucher_status", "closed")
    .order("eligible", { ascending: false })
    .order("voucher_id")
    .range((page - 1) * SHOWN, page * SHOWN - 1);
  if (error) throw new Error(error.message);
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / SHOWN));
  const to = (number: number) => <Link scroll={false} href={number > 1 ? `?queue=${number}#waiting-vouchers` : "?#waiting-vouchers"} />;
  return (
    <div id="waiting-vouchers" className="col-span-full scroll-mt-20">
      <GlanceCard icon={ReceiptText} title={w.pool} hint={w.poolHint} width="all" value={String(total)}>
        {data.length ? (
          <Lines>
            {data.map((row) => (
              <CashLine
                key={row.voucher_id}
                // what is still missing is fixed on the liquidation
                href={!row.eligible && row.liquidation_id ? `/liquidations/${row.liquidation_id}` : `/vouchers/${row.voucher_id}`}
                face={row.payee ?? ""}
                title={row.payee ?? "—"}
                note={`${row.pcv_number} · ${w.advance} ${formatPHPBig(row.advance_amount ?? 0)} · ${w.spent} ${row.total_spent === null ? w.notFiled : formatPHPBig(row.total_spent)}`}
                amount={formatPHPBig((row.eligible ? row.total_spent : row.advance_amount) ?? 0)}
                pill={<Pill tone={row.eligible ? "good" : "none"}>{row.eligible ? w.poolReady : (w.poolReasons[row.exclusion_reason ?? ""] ?? row.exclusion_reason)}</Pill>}
              />
            ))}
          </Lines>
        ) : <Nothing>{w.poolNone}</Nothing>}
        {pages > 1 ? (
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            {page > 1 ? <Button variant="outline" nativeButton={false} render={to(page - 1)}>{w.newer}</Button> : <span />}
            <span className="tabular-nums">{w.pageOf(page, pages)}</span>
            {page < pages ? <Button variant="outline" nativeButton={false} render={to(page + 1)}>{w.older}</Button> : <span />}
          </div>
        ) : null}
      </GlanceCard>
    </div>
  );
}
