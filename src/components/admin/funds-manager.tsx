"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Landmark, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import { FundFormDialog } from "@/components/admin/fund-form-dialog";
import { FundRule } from "@/components/admin/fund-rule";
import type { CustodianOption, FundRow } from "@/components/admin/types";
import { PageHeader } from "@/components/layout/page-header";
import { AmountBars, GlanceCard, GlanceGrid, HowItWorks, Nothing, mainButton } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatPHPBig } from "@/lib/money";
import { cn } from "@/lib/utils";

export function FundsManager({ funds, custodians }: { funds: FundRow[]; custodians: CustodianOption[] }) {
  const words = useMessages().funds;
  const w = words.setup;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FundRow | null>(null);

  function show(fund: FundRow | null) {
    setEditing(fund);
    setOpen(true);
  }

  const active = funds.filter((fund) => fund.is_active);
  const total = active.reduce((sum, fund) => sum + Math.round(Number(fund.amount) * 100), 0) / 100;

  return (
    <div className="space-y-5">
      <PageHeader
        title={w.title}
        description={w.description}
        actions={<Button className={mainButton} onClick={() => show(null)}><Plus />{w.create}</Button>}
      />

      {funds.length === 0 ? (
        <GlanceCard icon={Landmark} title={w.none} hint={w.noneSay} width="all"><Nothing icon={Landmark}>{w.noneSay}</Nothing></GlanceCard>
      ) : (
        <GlanceGrid early>
          {active.length > 1 ? (
            <GlanceCard icon={Landmark} title={w.all} hint={w.allHint} value={formatPHPBig(total)} width="all">
              <AmountBars rows={[...active].sort((a, b) => Number(b.amount) - Number(a.amount)).map((fund) => ({ key: fund.id, label: fund.name, amount: Number(fund.amount) }))} />
            </GlanceCard>
          ) : null}
          {funds.map((fund) => {
            const amount = Number(fund.amount);
            const facts: [string, string, string?][] = [
              [w.approvalFrom, formatPHPBig(Number(fund.approval_threshold)), w.approvalSay],
              [w.low, w.lowBelow(formatPHPBig(Math.round(amount * fund.low_balance_pct) / 100), fund.low_balance_pct)],
              [w.ledger, fund.sheet_ledger ? w.sheet : w.databaseOnly, fund.sheet_ledger ? undefined : w.tags(fund.expense_tags.length)],
            ];
            return (
              <GlanceCard key={fund.id} icon={Landmark} title={fund.is_active ? fund.name : words.assign.inactive(fund.name)} hint={fund.custodian_names.join(", ") || w.unassigned} value={formatPHPBig(amount)} width="split">
                <div><FundRule amount={amount} limit={Number(fund.per_txn_limit)} w={words.rule} /></div>
                <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                  {facts.map(([name, value, note], index) => (
                    <div key={name} className={cn("min-w-0 rounded-2xl bg-background p-3", index === 2 && "max-sm:col-span-2")}>
                      <dt className="text-[13px] leading-snug text-muted-foreground">{name}</dt>
                      <dd className="font-semibold [overflow-wrap:anywhere] tabular-nums">{value}{note ? <span className="block text-[13px] leading-snug font-normal text-muted-foreground">{note}</span> : null}</dd>
                    </div>
                  ))}
                </dl>
                <Button variant="outline" className="mt-auto h-11 px-5 sm:self-start" onClick={() => show(fund)}><Pencil />{w.edit}</Button>
              </GlanceCard>
            );
          })}
        </GlanceGrid>
      )}
      <HowItWorks title={w.how}>{w.rules.map(([name, say]) => <p key={name}><b>{name}</b> {say}</p>)}</HowItWorks>

      {open ? (
        <FundFormDialog
          open
          onOpenChange={setOpen}
          fund={editing}
          custodians={custodians}
          onSaved={() => {
            toast.success(editing ? w.updated : w.created);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
