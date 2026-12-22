"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { withdrawLiquidation } from "@/actions/liquidations";
import { usePending } from "@/lib/use-single-flight";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { useMessages } from "@/i18n/client";

// The person who filed it takes it back while nobody has started reviewing it. `blocked` says why that is no longer possible.
export function WithdrawLiquidation({ id, blocked }: { id: string; blocked: string | null }) {
  const router = useRouter();
  const m = useMessages().liquidation.withdraw;
  const [open, setOpen] = useState(false);
  const [pending, setPending, isBusy] = usePending();
  async function withdraw(reason: string) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await withdrawLiquidation(id, reason);
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(m.done);
      setOpen(false); router.refresh();
    } catch { toast.error(m.failed); }
    finally { setPending(false); }
  }
  if (blocked) return <p className="text-sm text-muted-foreground print:hidden">{blocked}</p>;
  return <div className="print:hidden">
    <Button variant="outline" className="h-11" disabled={pending} onClick={() => setOpen(true)}>{m.button}</Button>
    <ReasonDialog open={open} onOpenChange={setOpen} title={m.title}
      description={m.body}
      label={m.why} placeholder={m.example} confirmLabel={m.button}
      pending={pending} onSubmit={reason => void withdraw(reason)} />
  </div>;
}
