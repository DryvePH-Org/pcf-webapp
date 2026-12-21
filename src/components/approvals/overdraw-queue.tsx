"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, ExternalLink, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";

import { decideFundOverdraw } from "@/actions/overdraw";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MoneyText } from "@/components/shared/money-text";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/dates";
import { formatPHP } from "@/lib/money";
import { useGuardedTransition } from "@/lib/use-single-flight";

export type OverdrawItem = {
  id: string;
  kind: "release" | "reimbursement";
  fund_name: string;
  what: string;
  href: string;
  amount: number;
  cash_on_hand: number;
  requested_by_name: string;
  requested_at: string;
};

// Payments waiting for an administrator because the fund does not have the cash.
export function OverdrawQueue({ items }: { items: OverdrawItem[] }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<{ id: string; approve: boolean } | null>(null);
  const [pending, startTransition] = useGuardedTransition();
  const item = dialog ? items.find((i) => i.id === dialog.id) ?? null : null;

  function decide(id: string, approve: boolean, note?: string) {
    startTransition(async () => {
      const result = await decideFundOverdraw({ id, approve, note });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(approve ? "Approved. The custodian can now release it." : "Declined. The custodian has been told.");
      setDialog(null);
      router.refresh();
    });
  }

  return (
    <Card className="border-amber-300 dark:border-amber-700">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlert className="size-4 text-amber-600" aria-hidden />
          Going below zero ({items.length})
        </CardTitle>
        <CardDescription>
          These payments are bigger than the cash left in the fund. Nothing is paid until you approve; then the fund&apos;s
          balance goes negative until it is replenished.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-medium">
                  {i.fund_name} · {i.what}
                </p>
                <p className="text-muted-foreground">
                  Needs <MoneyText value={i.amount} />, has <MoneyText value={i.cash_on_hand} />, after:{" "}
                  <span className="font-medium text-destructive">
                    <MoneyText value={i.cash_on_hand - i.amount} />
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Asked by {i.requested_by_name} · {formatDateTime(i.requested_at)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button variant="ghost" size="sm" render={<Link href={i.href} />}>
                  <ExternalLink aria-hidden /> Open
                </Button>
                <Button variant="outline" size="sm" disabled={pending} onClick={() => setDialog({ id: i.id, approve: false })}>
                  <X aria-hidden /> Decline
                </Button>
                <Button size="sm" disabled={pending} onClick={() => setDialog({ id: i.id, approve: true })}>
                  <CircleCheck aria-hidden /> Approve
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>

      {item && dialog?.approve ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title="Let this fund go below zero?"
          description={
            <>
              {item.fund_name} has {formatPHP(item.cash_on_hand)} and {item.what} needs {formatPHP(item.amount)}. After it
              is paid, the fund will show {formatPHP(item.cash_on_hand - item.amount)} until it is replenished.
            </>
          }
          confirmLabel="Approve"
          pending={pending}
          onConfirm={() => decide(item.id, true)}
        />
      ) : null}

      {item && dialog && !dialog.approve ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title="Decline going below zero"
          description="Nothing is paid. The custodian is told with your reason."
          label="Why?"
          placeholder="Example: wait for the replenishment on Friday."
          confirmLabel="Decline"
          destructive
          pending={pending}
          onSubmit={(reason) => decide(item.id, false, reason)}
        />
      ) : null}
    </Card>
  );
}
