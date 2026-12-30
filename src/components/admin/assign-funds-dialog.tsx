"use client";

import { useState } from "react";

import { setCustodianFunds } from "@/actions/users";
import type { FundAssignmentOption } from "@/components/admin/types";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatPHPBig } from "@/lib/money";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

export function AssignFundsDialog({ user, funds, open, onOpenChange, onSaved }: {
  user: { id: string; full_name: string };
  funds: FundAssignmentOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const words = useMessages().settings;
  const w = words.assign;
  const [selected, setSelected] = useState(() => new Set(funds.filter((fund) => fund.custodian_ids.includes(user.id)).map((fund) => fund.id)));
  const [saving, setSaving, isBusy] = usePending();
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function save() {
    if (isBusy()) return;
    setSaving(true);
    setError(null);
    try {
      const result = await setCustodianFunds({ userId: user.id, fundIds: [...selected] });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onOpenChange(false);
      onSaved();
    } catch {
      setError(words.tryAgain);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={w.title(user.full_name)} description={w.say}>
      <div className="space-y-4">
        {funds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{w.none}</p>
        ) : (
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {funds.map((fund) => {
              const others = fund.custodian_names.filter((_, index) => fund.custodian_ids[index] !== user.id);
              const ticked = selected.has(fund.id);
              return (
                <li key={fund.id}>
                  <label htmlFor={`fund-${fund.id}`} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-3.5 py-2.5", ticked ? "bg-brand-soft" : "bg-background hover:bg-accent")}>
                    <input id={`fund-${fund.id}`} type="checkbox" className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring" disabled={saving} checked={ticked} onChange={() => toggle(fund.id)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 text-[15px] font-semibold [overflow-wrap:anywhere]">{fund.name}</span>
                        <span className="shrink-0 text-sm tabular-nums">{formatPHPBig(Number(fund.amount))}</span>
                      </span>
                      <span className="block text-[13px] leading-snug text-muted-foreground">{others.length ? w.others(others.join(", ")) : w.noOthers}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="h-12 px-5 text-[15px]" onClick={() => onOpenChange(false)} disabled={saving}>{words.cancel}</Button>
          <Button type="button" className="h-12 px-6 text-[15px]" onClick={() => void save()} disabled={saving}>{saving ? words.saving : w.save}</Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
