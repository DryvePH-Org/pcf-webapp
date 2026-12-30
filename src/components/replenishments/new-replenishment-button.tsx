"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createReplenishment, listReplenishmentCandidates } from "@/actions/replenishments";
import { VoucherChecklist, type ChecklistVoucher } from "@/components/replenishments/voucher-checklist";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import type { ReplenishmentFundOption } from "@/components/replenishments/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMessages } from "@/i18n/client";
import { formatPHP } from "@/lib/money";

export function NewReplenishmentButton({
  funds,
  className,
}: {
  funds: ReplenishmentFundOption[];
  className?: string;
}) {
  const messages = useMessages().replenishments;
  const { create: w, act } = messages;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [fundId, setFundId] = useState(funds[0]?.fund_id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending, isBusy] = usePending();
  // The ready vouchers of the chosen fund; all are ticked, and the custodian unticks the ones this request does not refill.
  const [vouchers, setVouchers] = useState<ChecklistVoucher[] | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  // the request still waiting for Accounting, which the ticked vouchers join
  const [openRequestNo, setOpenRequestNo] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !fundId) return;
    let current = true;
    listReplenishmentCandidates(fundId).then((result) => {
      if (!current) return;
      if (!result.ok) {
        setError(result.error);
        setVouchers([]);
        return;
      }
      const list = result.vouchers.map((row) => ({
        id: row.voucher_id,
        pcv_number: row.pcv_number,
        payee: row.payee,
        voucher_date: row.voucher_date,
        amount: row.total_spent,
      }));
      setVouchers(list);
      setChecked(list.map((row) => row.id));
      setOpenRequestNo(result.openRequestNo);
    });
    return () => {
      current = false;
    };
  }, [open, fundId]);

  const items = funds.map((fund) => ({
    value: fund.fund_id,
    label: `${fund.fund_name} · ${messages.vouchers(fund.voucher_count)} · ${formatPHP(fund.total)}`,
  }));

  async function create() {
    if (isBusy()) return;
    setPending(true);
    setError(null);
    let leaving = false;
    try {
      const result = await createReplenishment({ fund_id: fundId, voucher_ids: checked });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(
        result.added
          ? w.added
          : w.sent,
      );
      leaving = true;
      setOpen(false);
      router.push(`/replenishments/${result.id}`);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : act.failed,
      );
    } finally {
      if (!leaving) setPending(false);
    }
  }

  return (
    <>
      <Button
        size="xl"
        className={cn("max-sm:w-full", className)}
        onClick={() => {
          setVouchers(null);
          setOpenRequestNo(null);
          setError(null);
          setOpen(true);
        }}
        disabled={funds.length === 0}
        title={
          funds.length === 0
            ? w.none
            : undefined
        }
      >
        <Plus />
        {w.button}
      </Button>

      {open ? (
        <ResponsiveDialog
          open
          onOpenChange={(next) => {
            if (!next) setOpen(false);
          }}
          title={w.title}
          description={w.body}
        >
          <div className="space-y-2">
            <Label htmlFor="replenishment-fund">{w.fund}</Label>
            <Select
              value={fundId}
              onValueChange={(value) => {
                setFundId(value ?? "");
                setVouchers(null);
                setOpenRequestNo(null);
                setError(null);
              }}
              items={items}
              disabled={funds.length <= 1 || pending}
            >
              <SelectTrigger
                id="replenishment-fund"
                className="w-full"
                aria-invalid={Boolean(error)}
              >
                <SelectValue placeholder={w.pick} />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
          {openRequestNo ? (
            <p className="rounded-2xl bg-wait-soft p-3 text-sm text-wait">
              {w.joins(openRequestNo)}
            </p>
          ) : null}
          {vouchers === null ? (
            <p className="text-sm text-muted-foreground">{w.loading}</p>
          ) : (
            <VoucherChecklist
              vouchers={vouchers}
              checked={checked}
              onChange={setChecked}
              disabled={pending}
              totalLabel={w.total}
            />
          )}
          <div className="-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              {act.cancel}
            </Button>
            <Button
              type="button"
              onClick={create}
              disabled={pending || !fundId || checked.length === 0}
            >
              {pending
                ? w.sending
                : openRequestNo
                  ? w.addTo(openRequestNo)
                  : w.send}
            </Button>
          </div>
        </ResponsiveDialog>
      ) : null}
    </>
  );
}
