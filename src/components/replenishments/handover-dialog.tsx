"use client";

import { useEffect, useId, useRef, useState } from "react";

import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { formatPHP, parseMoney } from "@/lib/money";
import { useClickLatch } from "@/lib/use-single-flight";

export type HandoverInput = { handedOverOn: string; amount: string; note: string };

// Accounting confirms the cash handover: the day the cash really changed hands (it can be earlier than today when the
// approvals were recorded late, or even earlier than the request) and how much was handed over. No reason is asked.
export function HandoverDialog({
  open,
  onOpenChange,
  total,
  today,
  prepared,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  total: string;
  today: string;
  prepared: string;
  pending: boolean;
  onSubmit: (input: HandoverInput) => void;
}) {
  const { hand: w, act } = useMessages().replenishments;
  const id = useId();
  const [on, setOn] = useState(today);
  const [amount, setAmount] = useState(Number(total).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const { once, release } = useClickLatch();
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending) release();
    wasPending.current = pending;
  }, [pending, release]);

  const cents = parseMoney(amount);
  // Accounting sometimes releases the cash before the custodian prepares the request in the app (up to 90 days).
  const earliest = new Date(Date.parse(`${prepared}T00:00:00Z`) - 90 * 86400000).toISOString().slice(0, 10);

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={w.title}
      description={w.body(formatPHP(total))}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${id}-on`}>{w.day}</Label>
          <Input id={`${id}-on`} type="date" min={earliest} max={today} value={on} disabled={pending} onChange={(event) => { setOn(event.target.value); setError(null); }} />
          <p className="text-xs text-muted-foreground">{w.dayHint(prepared)}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-amount`}>{w.amount}</Label>
          <Input id={`${id}-amount`} inputMode="decimal" className="text-right tabular-nums" value={amount} disabled={pending} onChange={(event) => { setAmount(event.target.value); setError(null); }} />
        </div>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      </div>
      <div className="-mx-4 -mb-4 mt-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>{act.cancel}</Button>
        <Button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!on) return setError(w.noDay);
            if (cents === null || cents <= 0) return setError(w.noAmount);
            once(() => onSubmit({ handedOverOn: on, amount: amount.trim(), note: "" }));
          }}
        >
          {pending ? act.working : w.confirm}
        </Button>
      </div>
    </ResponsiveDialog>
  );
}
