"use client";

import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { saveFund } from "@/actions/funds";
import type { CustodianOption, FundRow } from "@/components/admin/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { formatPHP, parseMoney } from "@/lib/money";
import {
  fundFormSchema,
  type FundFormValues,
} from "@/lib/validators/fund";
import { cn } from "@/lib/utils";

const emptyValues: FundFormValues = {
  name: "",
  amount: "",
  per_txn_limit: "",
  approval_threshold: "3000.00",
  low_balance_pct: 25,
  custodian_ids: [],
  sheet_ledger: true,
  expense_tags: "",
};

export function FundFormDialog({
  open,
  onOpenChange,
  fund,
  custodians,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fund: FundRow | null;
  custodians: CustodianOption[];
  onSaved: () => void;
}) {
  const w = useMessages().funds.form;
  const form = useForm<FundFormValues>({
    resolver: zodResolver(fundFormSchema),
    defaultValues: fund
      ? {
          name: fund.name,
          amount: fund.amount,
          per_txn_limit: fund.per_txn_limit,
          approval_threshold: fund.approval_threshold,
          low_balance_pct: fund.low_balance_pct,
          custodian_ids: fund.custodian_ids,
          sheet_ledger: fund.sheet_ledger,
          expense_tags: fund.expense_tags.join("\n"),
        }
      : emptyValues,
  });
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting, isBusy] = usePending();
  const [pendingValues, setPendingValues] = useState<FundFormValues | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function persist(values: FundFormValues, confirmed: boolean) {
    if (isBusy()) return;
    setSubmitting(true);
    setServerError(null);
    let result: Awaited<ReturnType<typeof saveFund>>;
    try {
      result = await saveFund({ ...values, id: fund?.id, confirmAmountChange: confirmed });
    } catch {
      setServerError(w.failed);
      return;
    } finally {
      setSubmitting(false);
    }

    if (!result.ok) {
      setServerError(result.error);
      if (result.fieldErrors) {
        for (const [key, messages] of Object.entries(result.fieldErrors)) {
          form.setError(key as keyof FundFormValues, {
            message: messages[0],
          });
        }
      }
      return;
    }

    onOpenChange(false);
    onSaved();
  }

  function onSubmit(values: FundFormValues) {
    const amountChanged =
      fund !== null && parseMoney(values.amount) !== parseMoney(fund.amount);
    if (amountChanged) {
      setPendingValues(values);
      setConfirmOpen(true);
      return;
    }
    void persist(values, false);
  }

  const errors = form.formState.errors;
  const [keepsSheet, amountNow, lowNow] = useWatch({ control: form.control, name: ["sheet_ledger", "amount", "low_balance_pct"] });
  const amountTyped = parseMoney(amountNow);
  const lowAt = amountTyped !== null && amountTyped > 0 && lowNow >= 1 && lowNow <= 100 ? formatPHP(Math.round((amountTyped * lowNow) / 100) / 100) : null;

  // what is wrong with a field, or else one line about it
  const under = (key: keyof FundFormValues, say?: string | null) => {
    const wrong = errors[key]?.message;
    if (wrong) return <p id={`fund-${key}-say`} className="text-[13px] leading-snug text-destructive">{w.errors[wrong] ?? wrong}</p>;
    return say ? <p id={`fund-${key}-say`} className="text-[13px] leading-snug text-muted-foreground">{say}</p> : null;
  };
  const field = (key: "name" | "amount" | "per_txn_limit" | "approval_threshold" | "low_balance_pct") => ({ className: "h-12 text-base md:text-[15px]", "aria-invalid": Boolean(errors[key]), "aria-describedby": `fund-${key}-say` });
  const tick = "mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring";

  return (
    <>
      <ResponsiveDialog
        open={open && !confirmOpen}
        onOpenChange={onOpenChange}
        title={fund ? w.editTitle : w.newTitle}
        description={fund ? w.editSay : w.newSay}
      >
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="fund-name">{w.name}</Label>
            <Input id="fund-name" maxLength={80} placeholder="Main Petty Cash" {...form.register("name")} {...field("name")} />
            {under("name")}
          </div>

          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="fund-amount">{w.amount}</Label>
              <Input id="fund-amount" maxLength={13} inputMode="decimal" placeholder="10000.00" {...form.register("amount")} {...field("amount")} />
              {under("amount")}
            </div>
            <div className="space-y-2">
              <Label htmlFor="fund-low">{w.low}</Label>
              <Input id="fund-low" type="number" min={1} max={100} inputMode="numeric" {...form.register("low_balance_pct", { valueAsNumber: true })} {...field("low_balance_pct")} />
              {under("low_balance_pct", lowAt ? w.lowSay(lowAt) : null)}
            </div>
            <div className="space-y-2">
              <Label htmlFor="fund-limit">{w.limit}</Label>
              <Input id="fund-limit" maxLength={13} inputMode="decimal" placeholder="1000.00" {...form.register("per_txn_limit")} {...field("per_txn_limit")} />
              {under("per_txn_limit", w.limitSay)}
            </div>
            <div className="space-y-2">
              <Label htmlFor="fund-approval">{w.approval}</Label>
              <Input id="fund-approval" maxLength={13} inputMode="decimal" placeholder="3000.00" {...form.register("approval_threshold")} {...field("approval_threshold")} />
              {under("approval_threshold", w.approvalSay)}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm leading-none font-medium">{w.custodians}</legend>
            <Controller
              control={form.control}
              name="custodian_ids"
              render={({ field: chosen }) => (
                <ul className="max-h-52 space-y-1.5 overflow-y-auto">
                  {custodians.length === 0 ? <li className="text-sm text-muted-foreground">{w.custodiansNone}</li> : null}
                  {custodians.map((custodian) => {
                    const ticked = chosen.value.includes(custodian.id);
                    return (
                      <li key={custodian.id}>
                        <label className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2 text-[15px] font-medium", ticked ? "bg-brand-soft" : "bg-background hover:bg-accent")}>
                          <input
                            type="checkbox"
                            className={cn(tick, "mt-0")}
                            checked={ticked}
                            onChange={(event) => chosen.onChange(event.target.checked ? [...chosen.value, custodian.id] : chosen.value.filter((id) => id !== custodian.id))}
                          />
                          <span className="min-w-0 [overflow-wrap:anywhere]">{custodian.full_name}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            />
            {under("custodian_ids", w.custodiansSay)}
          </fieldset>

          <div className="space-y-2">
            <p className="text-sm leading-none font-medium">{w.ledger}</p>
            <Controller
              control={form.control}
              name="sheet_ledger"
              render={({ field: ledger }) => (
                <label className="flex items-start gap-3 rounded-2xl bg-background p-3.5 text-[15px] leading-snug">
                  <input type="checkbox" className={tick} checked={!ledger.value} disabled={fund !== null} onChange={(event) => ledger.onChange(!event.target.checked)} />
                  <span>
                    {w.databaseOnly}
                    <span className="mt-0.5 block text-[13px] text-muted-foreground">{fund ? w.databaseFixed : w.databaseNew}</span>
                  </span>
                </label>
              )}
            />
          </div>

          {!keepsSheet ? (
            <div className="space-y-2">
              <Label htmlFor="fund-tags">{w.tags}</Label>
              <textarea
                id="fund-tags"
                rows={6}
                className="w-full rounded-xl border border-input bg-card px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-[15px]"
                placeholder={"MEALS\nFUEL\nTRANSPORTATION"}
                {...form.register("expense_tags")}
              />
              {under("expense_tags", w.tagsSay)}
            </div>
          ) : null}

          {serverError ? (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          ) : null}

          {/* always in view: the form is longer than a phone */}
          <div className="sticky bottom-[calc(-1rem-env(safe-area-inset-bottom))] z-10 -mx-4 -mb-[calc(1rem+env(safe-area-inset-bottom))] flex gap-2 border-t bg-popover p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:justify-end">
            <Button type="button" variant="outline" className="h-12 px-5 text-[15px]" onClick={() => onOpenChange(false)} disabled={submitting}>{w.cancel}</Button>
            <Button type="submit" className="h-12 px-6 text-[15px] max-sm:flex-1" disabled={submitting}>{submitting ? w.saving : fund ? w.save : w.create}</Button>
          </div>
        </form>
      </ResponsiveDialog>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(next) => {
          setConfirmOpen(next);
          if (!next) setPendingValues(null);
        }}
        title={w.changeTitle}
        description={fund && pendingValues ? w.changeSay(formatPHP(fund.amount), formatPHP(pendingValues.amount)) : w.editSay}
        confirmLabel={w.changeConfirm}
        pending={submitting}
        onConfirm={() => {
          setConfirmOpen(false);
          if (pendingValues) void persist(pendingValues, true);
        }}
      />
    </>
  );
}
