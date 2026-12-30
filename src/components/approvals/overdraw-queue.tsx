"use client";

import { useState } from "react";
import Link from "@/components/shared/link";
import { useRouter } from "next/navigation";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { decideFundOverdraw } from "@/actions/overdraw";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { GlanceCard, sideButton } from "@/components/shared/glance";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatDateTime } from "@/lib/dates";
import { formatPHPBig } from "@/lib/money";
import { useGuardedTransition } from "@/lib/use-single-flight";

export type OverdrawItem = {
  id: string;
  fund: string;
  what: string;
  href: string;
  amount: number;
  cash: number;
  by: string;
  at: string;
};

// Payments waiting for an administrator because the fund does not have the cash.
export function OverdrawQueue({ items }: { items: OverdrawItem[] }) {
  const messages = useMessages().approvals;
  const w = messages.below;
  const router = useRouter();
  const [dialog, setDialog] = useState<{ id: string; approve: boolean } | null>(null);
  const [pending, startTransition] = useGuardedTransition();
  const item = dialog ? items.find((i) => i.id === dialog.id) ?? null : null;

  function decide(id: string, approve: boolean, note?: string) {
    startTransition(async () => {
      try {
        const result = await decideFundOverdraw({ id, approve, note });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(approve ? w.approved : w.declined);
        setDialog(null);
        router.refresh();
      } catch {
        toast.error(messages.failed);
      }
    });
  }

  return (
    <GlanceCard icon={TriangleAlert} title={w.title} hint={w.hint} width="all" value={String(items.length)}>
      <ul className="grid grid-cols-1 gap-2">
        {items.map((i) => (
          <li key={i.id} className="flex flex-col gap-4 rounded-2xl bg-late-soft p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-2.5">
              <div>
                <p className="text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{i.fund} · {i.what}</p>
                <p className="text-[13px] leading-snug text-muted-foreground">{w.by(i.by, formatDateTime(i.at))}</p>
              </div>
              <dl className="flex flex-wrap gap-x-6 gap-y-2">
                {([[w.needs, i.amount], [w.has, i.cash], [w.after, i.cash - i.amount]] as [string, number][]).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[13px] text-muted-foreground">{label}</dt>
                    <dd className={value < 0 ? "text-lg leading-tight font-bold text-late tabular-nums" : "text-lg leading-tight font-bold tabular-nums"}>{formatPHPBig(value)}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button size="xl" className="max-sm:w-full" disabled={pending} onClick={() => setDialog({ id: i.id, approve: true })}><CircleCheck />{messages.approve}</Button>
              <Button variant="outline" className={sideButton} disabled={pending} onClick={() => setDialog({ id: i.id, approve: false })}>{w.decline}</Button>
              <Button variant="outline" className={sideButton} nativeButton={false} render={<Link href={i.href} />}>{w.open}</Button>
            </div>
          </li>
        ))}
      </ul>

      {item && dialog?.approve ? (
        <ConfirmDialog open onOpenChange={(open) => !open && setDialog(null)} title={w.approveTitle} description={w.approveBody(item.fund, formatPHPBig(item.cash), formatPHPBig(item.amount), formatPHPBig(item.cash - item.amount))} confirmLabel={messages.approve} pending={pending} onConfirm={() => decide(item.id, true)} />
      ) : null}
      {item && dialog && !dialog.approve ? (
        <ReasonDialog open onOpenChange={(open) => !open && setDialog(null)} title={w.declineTitle} description={w.declineBody} label={w.why} placeholder={w.example} confirmLabel={w.decline} destructive pending={pending} onSubmit={(reason) => decide(item.id, false, reason)} />
      ) : null}
    </GlanceCard>
  );
}
