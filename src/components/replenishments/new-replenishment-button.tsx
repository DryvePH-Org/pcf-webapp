"use client";

import { useEffect, useState } from "react";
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
import { formatPHP } from "@/lib/money";

export function NewReplenishmentButton({
  funds,
}: {
  funds: ReplenishmentFundOption[];
}) {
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
    label: `${fund.fund_name} · ${fund.voucher_count} ${
      fund.voucher_count === 1 ? "voucher" : "vouchers"
    } · ${formatPHP(fund.total)}`,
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
          ? "Vouchers added to the request waiting for Accounting."
          : "Replenishment sent to Accounting.",
      );
      leaving = true;
      setOpen(false);
      router.push(`/replenishments/${result.id}`);
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Something went wrong.",
      );
    } finally {
      if (!leaving) setPending(false);
    }
  }

  return (
    <>
      <Button
        onClick={() => {
          setVouchers(null);
          setOpenRequestNo(null);
          setError(null);
          setOpen(true);
        }}
        disabled={funds.length === 0}
        title={
          funds.length === 0
            ? "No approved, settled liquidations are ready for replenishment."
            : undefined
        }
      >
        <Plus />
        New replenishment
      </Button>

      {open ? (
        <ResponsiveDialog
          open
          onOpenChange={(next) => {
            if (!next) setOpen(false);
          }}
          title="New replenishment"
          description="Tick the vouchers this replenishment refills: the ones the cash you are asking for covers. Unticked vouchers wait for the next replenishment. Only approved, settled liquidations are listed, up to 100. The total uses actual expenses. The request goes to Accounting at once. Cash changes only when Accounting confirms the handover."
        >
          <div className="space-y-2">
            <Label htmlFor="replenishment-fund">Fund</Label>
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
                <SelectValue placeholder="Select a fund" />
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
            <p className="rounded-md border bg-muted/50 p-3 text-sm">
              {openRequestNo} is still waiting for Accounting. The vouchers you tick are added to it, and its total goes up.
            </p>
          ) : null}
          {vouchers === null ? (
            <p className="text-sm text-muted-foreground">Loading the vouchers...</p>
          ) : (
            <VoucherChecklist
              vouchers={vouchers}
              checked={checked}
              onChange={setChecked}
              disabled={pending}
              totalLabel="This replenishment"
            />
          )}
          <div className="-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={create}
              disabled={pending || !fundId || checked.length === 0}
            >
              {pending
                ? "Sending..."
                : openRequestNo
                  ? `Add to ${openRequestNo}`
                  : "Send to Accounting"}
            </Button>
          </div>
        </ResponsiveDialog>
      ) : null}
    </>
  );
}
