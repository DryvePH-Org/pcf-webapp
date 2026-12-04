import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Activity } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { formatPHP } from "@/lib/money";
import { FLAG_LABEL, STAGE_LABEL, ageLabel, buildMonitor, type MonitorRow, type MonitorStage } from "@/lib/monitor";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

export const dynamic = "force-dynamic";

// Where the approver's own action is wanted, in amber; everyone else's step in grey.
const MINE: MonitorStage[] = ["waiting_approver", "to_review"];

export default async function MonitorPage() {
  await requireUser("/monitor");
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const now = new Date();
  const since = new Date(now.getTime() - 90 * 24 * 3600_000).toISOString();
  const [funds, open, edited, vouchers, balances] = await Promise.all([
    db.from("funds").select("id, name, per_txn_limit, is_active").order("name"),
    db.from("budget_requests").select("*").in("status", ["submitted", "awaiting_approver", "approved"]),
    db.from("budget_requests").select("*").not("edited_at", "is", null).gte("created_at", since),
    db
      .from("vouchers")
      .select("id, pcv_number, payee, particulars, amount, status, fund_id, released_at, updated_at, budget_request_id")
      .in("status", ["released", "rejected"]),
    db.from("fund_balance_v").select("fund_id, is_low"),
  ]);
  for (const result of [funds, open, edited, vouchers, balances]) if (result.error) throw new Error(result.error.message);
  const voucherIds = (vouchers.data ?? []).map((v) => v.id);
  const liquidations = voucherIds.length
    ? await db.from("liquidations").select("voucher_id, status, updated_at").in("voucher_id", voucherIds)
    : { data: [], error: null };
  if (liquidations.error) throw new Error(liquidations.error.message);

  const requests = [...new Map([...(open.data ?? []), ...(edited.data ?? [])].map((r) => [r.id, r])).values()];
  const rows = buildMonitor(
    {
      requests: requests.map((r) => ({ ...r, amount: Number(r.amount) })),
      vouchers: (vouchers.data ?? []).map((v) => ({ ...v, amount: Number(v.amount) })),
      liquidations: liquidations.data ?? [],
      limits: new Map((funds.data ?? []).map((f) => [f.id, Number(f.per_txn_limit)])),
      lowCash: new Set((balances.data ?? []).filter((b) => b.is_low && b.fund_id).map((b) => b.fund_id as string)),
    },
    now,
  );
  const byFund = new Map<string, MonitorRow[]>();
  for (const row of rows) byFund.set(row.fundId, [...(byFund.get(row.fundId) ?? []), row]);
  const fundList = (funds.data ?? []).filter((f) => byFund.has(f.id));
  const yours = rows.filter((row) => MINE.includes(row.stage)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monitor"
        description="Every open cash advance, where it is and who has it. Nothing waits for you except large requests and replenishments; the rest you review at the end."
        actions={<Badge variant={yours ? "default" : "secondary"}>{yours ? `${yours} for you` : `${rows.length} open`}</Badge>}
      />
      {rows.length === 0 ? (
        <EmptyState icon={Activity} title="Nothing open" description="Cash advances show here from the request until you review the finished liquidation." />
      ) : (
        fundList.map((fund) => {
          const list = byFund.get(fund.id) ?? [];
          return (
            <Card key={fund.id}>
              <CardHeader>
                <CardTitle>{fund.name}</CardTitle>
                <CardDescription>
                  {list.length} open · limit for one release {formatPHP(Number(fund.per_txn_limit))}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {list.map((row) => (
                  <Link
                    key={row.key}
                    href={row.href}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border p-3 transition-colors hover:bg-muted/60"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${MINE.includes(row.stage) ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground"}`}>
                          {STAGE_LABEL[row.stage].label}
                        </span>
                        <span className="font-mono text-sm font-semibold">{row.ref}</span>
                        {row.flags.map((flag) => (
                          <span key={flag} className={`rounded-full border px-2 py-0.5 text-xs ${flag === "flagged" || flag === "late" ? "border-destructive/40 text-destructive" : "text-muted-foreground"}`}>
                            {FLAG_LABEL[flag]}
                          </span>
                        ))}
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {row.person} · {row.what}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{formatPHP(row.amount)}</p>
                      <p className="text-xs text-muted-foreground">
                        {STAGE_LABEL[row.stage].who} has it · {ageLabel(row.since, now)}
                      </p>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
