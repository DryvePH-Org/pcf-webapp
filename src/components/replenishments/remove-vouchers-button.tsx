"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ListMinus } from "lucide-react";
import { toast } from "sonner";

import { removeReplenishmentVouchers } from "@/actions/replenishments";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { VoucherChecklist, checkedTotal, type ChecklistVoucher } from "@/components/replenishments/voucher-checklist";
import { Button } from "@/components/ui/button";
import { usePending } from "@/lib/use-single-flight";
import { formatPHP } from "@/lib/money";

// The preparer takes vouchers out of a draft or submitted request; they wait for the next replenishment.
export function RemoveVouchersButton({
  replenishmentId,
  submitted,
  vouchers,
}: {
  replenishmentId: string;
  submitted: boolean;
  vouchers: ChecklistVoucher[];
}) {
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
      toast.success(
        submitted
          ? "Vouchers taken out. The request is a draft again: submit it to Accounting."
          : "Vouchers taken out. They wait for the next replenishment.",
      );
      setOpen(false);
      setChecked([]);
      router.refresh();
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Something went wrong.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} disabled={vouchers.length < 2}>
        <ListMinus />
        Take vouchers out
      </Button>
      {open ? (
        <ResponsiveDialog
          open
          onOpenChange={(next) => {
            if (!next && !pending) setOpen(false);
          }}
          title="Take vouchers out of this request"
          description={`Tick the vouchers this replenishment does not refill. They go back to the pool and wait for the next replenishment.${
            submitted ? " The request goes back to draft, and you submit it to Accounting again." : ""
          }`}
        >
          <VoucherChecklist
            vouchers={vouchers}
            checked={checked}
            onChange={setChecked}
            disabled={pending}
            totalLabel="Taking out"
          />
          <p className="flex justify-between text-sm">
            <span>This request after</span>
            <span className="font-medium tabular-nums">{formatPHP(remaining)}</span>
          </p>
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
          <div className="-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={remove}
              disabled={pending || checked.length === 0 || checked.length === vouchers.length}
            >
              {pending ? "Taking out..." : `Take out ${checked.length || ""}`.trim()}
            </Button>
          </div>
        </ResponsiveDialog>
      ) : null}
    </>
  );
}
