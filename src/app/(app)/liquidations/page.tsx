import { StageLine } from "@/components/shared/stage-line";
import { loadStageLabels } from "@/lib/request-trail-data";
import { LiquidationDeadline } from "@/components/liquidations/deadline-indicator";
import { OptionSelect } from "@/components/shared/option-select";
import { ResponsiveList } from "@/components/shared/responsive-list";
import { MoneyText } from "@/components/shared/money-text";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Files } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { Callout } from "@/components/shared/callout";
import { LiquidationStatusPill } from "@/components/shared/flow-status-pills";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LIQUIDATION_LABELS, LIQUIDATION_STATUSES, liquidationDifference } from "@/lib/liquidation";
import { formatDate } from "@/lib/dates";
import { getMessages } from "@/i18n/server";
import type { Messages } from "@/i18n";

export default async function LiquidationsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string; mine?: string }> }) {
  const user = await requireUser("/liquidations");
  const msgs = await getMessages();
  const m = msgs.liquidation.list;
  const params = await searchParams;
  const page = /^\d+$/.test(params.page ?? "") ? Math.max(1, Math.min(100000, Number(params.page))) : 1;
  const status = LIQUIDATION_STATUSES.find(s => s === params.status);
  const mine = params.mine === "1" || user.role === "requester";
  const db = await createClient();
  let query = db.from("liquidations").select("*,vouchers(released_at)", { count: "exact" }).order("created_at", { ascending: false }).order("id");
  if (mine) query = query.eq("owner_id", user.id);
  if (status) query = query.eq("status", status);
  const { data, error, count } = await query.range((page - 1) * 20, page * 20 - 1);
  if (error) throw new Error(error.message);
  const outstanding = await db.rpc("my_outstanding_liquidations");
  if (outstanding.error) throw new Error("Could not load liquidation deadlines.");
  const stage = loadStageLabels(db, "liquidation", data.map(l => l.id), msgs.common.trail);
  const releasedByVoucher = new Map(outstanding.data.map(item => [item.voucher_id,item.released_at]));

  const pageLink = (next: number) => `/liquidations?${new URLSearchParams({ page: String(next), ...(status ? { status } : {}), ...(mine ? { mine: "1" } : {}) })}`;
  const hasFilters = Boolean(status) || (mine && user.role !== "requester");
  return (
    <div className="space-y-6">
      <PageHeader
        title={m.title}
        description={m.description}
        actions={
          <CsvExportButton
            filename={`liquidations-page-${page}.csv`}
            label={m.exportPage}
            header={["PCV", "Name", "Department", "Filing date", "Received", "Spent", "Difference (positive = return)", "Status"]}
            rows={data.map(l => [l.pcv_number, l.employee_name, l.department, l.filing_date, l.amount_received, l.total_spent, liquidationDifference(String(l.amount_received), String(l.total_spent)).centavos / 100, LIQUIDATION_LABELS[l.status]])}
          />
        }
      />
      <Callout tone="info" title={m.howTitle}>
        {m.howBody}
      </Callout>
      <Card>
        <CardContent>
          <form method="get" className="flex flex-wrap items-end gap-4">
            <div className="w-full space-y-1.5 sm:w-64">
              <Label htmlFor="liquidation-status">{m.status}</Label>
              <OptionSelect id="liquidation-status" name="status" defaultValue={status ?? ""} options={[{ value: "", label: m.allStatuses }, ...LIQUIDATION_STATUSES.map(s => ({ value: s, label: msgs.common.liquidationStatus[s] ?? s }))]} />
            </div>
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="mine" value="1" defaultChecked={mine} className="size-4 accent-primary" />
              {m.mineOnly}
            </label>
            <Button type="submit" variant="outline">{m.applyFilter}</Button>
            {hasFilters ? <Button variant="ghost" nativeButton={false} render={<Link href="/liquidations" />}>{m.clear}</Button> : null}
          </form>
        </CardContent>
      </Card>
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{count ?? 0}</span> {m.noun(count ?? 0)} · {m.page(page)}
      </p>
      <ResponsiveList
        rows={data}
        getRowKey={l => l.id}
        columns={[
          { key: "pcv", header: m.colVoucher, className: "whitespace-nowrap", cell: l => <Link className="font-mono font-semibold underline underline-offset-4" href={`/liquidations/${l.id}`}>{l.pcv_number}</Link> },
          { key: "person", header: m.colPerson, cell: l => <><span className="font-medium">{l.employee_name}</span><p className="text-sm text-muted-foreground">{l.fund_name}</p></> },
          { key: "received", header: m.received, headerClassName: "text-right", className: "text-right whitespace-nowrap", cell: l => <MoneyText value={l.amount_received} /> },
          { key: "spent", header: m.spent, headerClassName: "text-right", className: "text-right whitespace-nowrap", cell: l => <MoneyText value={l.total_spent} /> },
          { key: "result", header: m.result, headerClassName: "text-right", className: "text-right whitespace-nowrap", cell: l => <Result l={l} m={m} /> },
          { key: "status", header: m.status, cell: l => <div className="space-y-2"><LiquidationStatusPill status={l.status} /><StageLine labels={stage} id={l.id} /><LiquidationDeadline releasedAt={l.vouchers?.released_at ?? releasedByVoucher.get(l.voucher_id) ?? null} status={l.status}/></div> },
          { key: "date", header: m.colFiled, className: "whitespace-nowrap text-muted-foreground", cell: l => formatDate(l.filing_date) },
        ]}
        renderCard={l => (
          <Link href={`/liquidations/${l.id}`} className="block rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
            <Card>
              <CardContent className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <LiquidationStatusPill status={l.status} />
                  <span className="font-mono text-sm font-semibold">{l.pcv_number}</span>
                </div>
                <p className="font-medium">{l.employee_name} <span className="font-normal text-muted-foreground">· {l.fund_name}</span></p>
                <StageLine labels={stage} id={l.id} />
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/60 p-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">{m.received}</p><MoneyText value={l.amount_received} className="font-semibold" /></div>
                  <div><p className="text-xs text-muted-foreground">{m.spent}</p><MoneyText value={l.total_spent} className="font-semibold" /></div>
                  <div><p className="text-xs text-muted-foreground">{m.result}</p><Result l={l} m={m} /></div>
                </div>
                <LiquidationDeadline releasedAt={l.vouchers?.released_at ?? releasedByVoucher.get(l.voucher_id) ?? null} status={l.status}/><p className="text-xs text-muted-foreground">{m.filed(formatDate(l.filing_date))}</p>
              </CardContent>
            </Card>
          </Link>
        )}
        empty={<EmptyState icon={Files} title={m.emptyTitle} description={m.emptyBody} />}
      />
      <div className="flex justify-between gap-2">
        {page > 1 ? <Button variant="outline" nativeButton={false} render={<Link href={pageLink(page - 1)} />}>{m.previous}</Button> : <span />}
        {page * 20 < (count ?? 0) ? <Button variant="outline" nativeButton={false} render={<Link href={pageLink(page + 1)} />}>{m.next}</Button> : null}
      </div>
    </div>
  );
}

// Return (employee owes cash back) and reimbursement (fund owes the employee)
// are opposite directions, so they get opposite colours and plain words.
function Result({ l, m }: { l: { amount_received: number; total_spent: number }; m: Messages["liquidation"]["list"] }) {
  const diff = liquidationDifference(String(l.amount_received), String(l.total_spent));
  if (diff.kind === "none") return <span className="text-sm font-semibold text-emerald-700">{m.balanced}</span>;
  return (
    <span className={diff.kind === "return" ? "text-sm font-semibold text-amber-700" : "text-sm font-semibold text-sky-700"}>
      {diff.kind === "return" ? m.returnPrefix : m.owedPrefix}
      <MoneyText value={diff.amount} />
    </span>
  );
}
