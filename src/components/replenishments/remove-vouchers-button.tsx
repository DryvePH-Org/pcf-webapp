"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ListMinus } from "lucide-react";
import { toast } from "sonner";

import { removeReplenishmentVouchers } from "@/actions/replenishments";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { VoucherChecklist, checkedTotal, type ChecklistVoucher } from "@/components/replenishments/voucher-checklist";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";
import { formatPHP } from "@/lib/money";

// The preparer takes vouchers out of a request Accounting has not reviewed yet; they wait for the next replenishment.
export function RemoveVouchersButton({
  replenishmentId,
  vouchers,
  className,
}: {
  replenishmentId: string;
  vouchers: ChecklistVoucher[];
  className?: string;
}) {
  const { remove: w, act } = useMessages().replenishments;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending, isBusy] = usePending();
  const remaining = checkedTotal(vouchers, vouchers.map((voucher) => voucher.id)) - checkedTotal(vouchers, checked);

  async function remove() {
    if (isBusy()) return;
    setPending(true);
    setError(null);
    try {
      const result = await removeReplenishmentVouchers(replenishmentId, checked);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(w.done);
      setOpen(false);
      setChecked([]);
      router.refresh();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : act.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className={className} onClick={() => setOpen(true)} disabled={vouchers.length < 2}>
        <ListMinus />
        {w.button}
      </Button>
      {open ? (
        <ResponsiveDialog
          open
          onOpenChange={(next) => {
            if (!next && !pending) setOpen(false);
          }}
          title={w.title}
          description={w.body}
        >
          <VoucherChecklist
            vouchers={vouchers}
            checked={checked}
            onChange={setChecked}
            disabled={pending}
            totalLabel={w.total}
          />
          <p className="flex justify-between text-sm">
            <span>{w.after}</span>
            <span className="font-medium tabular-nums">{formatPHP(remaining)}</span>
          </p>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <div className="-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {act.cancel}
            </Button>
            <Button
              type="button"
              onClick={remove}
              disabled={pending || checked.length === 0 || checked.length === vouchers.length}
            >
              {pending ? w.doing : w.do(checked.length)}
            </Button>
          </div>
        </ResponsiveDialog>
      ) : null}
    </>
  );
}
