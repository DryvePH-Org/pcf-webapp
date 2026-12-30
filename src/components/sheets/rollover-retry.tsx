"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { retrySheetRollover } from "@/actions/sheets";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

// Sends a replenishment's sheet job to Grokbot again. The bot checks the sheet first, so no second marker is written.
export function RolloverRetry({ id }: { id: string }) {
  const w = useMessages().sheets.marker;
  const [pending, setPending, isBusy] = usePending();
  const router = useRouter();
  return (
    <Button
      disabled={pending}
      variant="outline"
      className="h-11"
      onClick={async () => {
        if (isBusy()) return;
        setPending(true);
        try {
          const result = await retrySheetRollover(id);
          if (result.ok) toast.success(w.asked);
          else toast.error(result.error ?? w.failed);
          router.refresh();
        } catch {
          toast.error(w.interrupted);
        } finally {
          setPending(false);
        }
      }}
    >
      {pending ? w.asking : w.retry}
    </Button>
  );
}
