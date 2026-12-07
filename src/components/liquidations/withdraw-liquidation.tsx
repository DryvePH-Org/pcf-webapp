"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { withdrawLiquidation } from "@/actions/liquidations";
import { usePending } from "@/lib/use-single-flight";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/shared/reason-dialog";

// The person who filed it takes it back while nobody has started reviewing it. `blocked` says why that is no longer possible.
export function WithdrawLiquidation({ id, blocked }: { id: string; blocked: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending, isBusy] = usePending();
  async function withdraw(reason: string) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await withdrawLiquidation(id, reason);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("Liquidation withdrawn. It is a draft again");
      setOpen(false); router.refresh();
    } catch { toast.error("Could not withdraw it. Try again."); }
    finally { setPending(false); }
  }
  if (blocked) return <p className="text-sm text-muted-foreground print:hidden">{blocked}</p>;
  return <div className="print:hidden">
    <Button variant="outline" className="h-11" disabled={pending} onClick={() => setOpen(true)}>Withdraw liquidation</Button>
    <ReasonDialog open={open} onOpenChange={setOpen} title="Withdraw this liquidation?"
      description="It goes back to a draft with its expenses and pictures, so you can fix it and submit again. The custodian is told, with your reason."
      label="Why are you withdrawing it?" placeholder="For example: I attached the wrong receipt" confirmLabel="Withdraw liquidation"
      pending={pending} onSubmit={reason => void withdraw(reason)} />
  </div>;
}
