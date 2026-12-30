"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { setFundSelfApproval } from "@/actions/funds";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

// Per-fund switch: may this fund's custodians approve their own budget request and liquidation?
export function FundSelfApproval({ fundId, name, allowed }: { fundId: string; name: string; allowed: boolean }) {
  const w = useMessages().funds.self;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending, isBusy] = usePending();

  async function apply() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await setFundSelfApproval({ fundId, allowed: !allowed });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(allowed ? w.off : w.on);
      setOpen(false);
      router.refresh();
    } catch {
      toast.error(w.failed);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button className="h-11 px-4" variant="outline" onClick={() => setOpen(true)}>
        {allowed ? w.turnOff : w.allow}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={allowed ? w.offTitle(name) : w.allowTitle(name)}
        description={allowed ? w.offSay : w.allowSay}
        confirmLabel={allowed ? w.offConfirm : w.allowConfirm}
        pending={pending}
        onConfirm={() => void apply()}
      />
    </>
  );
}
