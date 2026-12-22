"use client";

import { useState } from "react";

import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { isPositiveMoney } from "@/lib/money";

type Values = { amount: string; particulars: string; reason: string; date: string };

// A cost with no receipt: four fields the requester types, so it never gets forgotten.
export function NoReceiptDialog({
  open,
  onOpenChange,
  filingDate,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filingDate: string;
  onAdd: (values: Values) => void;
}) {
  const m = useMessages().quick;
  const blank = { amount: "", particulars: "", reason: "", date: filingDate };
  const [values, setValues] = useState<Values>(blank);
  const [tried, setTried] = useState(false);
  const bad = {
    amount: !isPositiveMoney(values.amount),
    particulars: !values.particulars.trim(),
    reason: !values.reason.trim(),
    date: !values.date,
  };
  const field = (key: keyof Values, label: string, input: React.ReactNode) => (
    <div className="space-y-1.5">
      <Label htmlFor={`no-receipt-${key}`}>{label}</Label>
      {input}
      {tried && bad[key] ? <p className="text-xs font-medium text-destructive">{m.needed}</p> : null}
    </div>
  );
  const set = (key: keyof Values) => (event: React.ChangeEvent<HTMLInputElement>) => setValues((current) => ({ ...current, [key]: event.target.value }));
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setValues(blank);
          setTried(false);
        }
        onOpenChange(next);
      }}
      title={m.noReceiptTitle}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (Object.values(bad).some(Boolean)) return;
          onAdd({ ...values, particulars: values.particulars.trim(), reason: values.reason.trim() });
          setValues(blank);
          setTried(false);
        }}
      >
        {field("amount", m.amount, <Input id="no-receipt-amount" inputMode="decimal" maxLength={13} placeholder="0.00" className="text-right tabular-nums" autoFocus value={values.amount} aria-invalid={tried && bad.amount} onChange={set("amount")} />)}
        {field("particulars", m.about, <Input id="no-receipt-particulars" maxLength={300} placeholder={m.aboutPlaceholder} value={values.particulars} aria-invalid={tried && bad.particulars} onChange={set("particulars")} />)}
        {field("reason", m.whyNoReceipt, <Input id="no-receipt-reason" maxLength={300} placeholder={m.whyPlaceholder} value={values.reason} aria-invalid={tried && bad.reason} onChange={set("reason")} />)}
        {field("date", m.dateSpent, <Input id="no-receipt-date" type="date" value={values.date} aria-invalid={tried && bad.date} onChange={set("date")} />)}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{m.cancel}</Button>
          <Button type="submit">{m.addCost}</Button>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
