"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { retrySheetRollover } from "@/actions/sheets";
import { Button } from "@/components/ui/button";
import { usePending } from "@/lib/use-single-flight";

// Sends a replenishment's sheet job to Grokbot again. The bot checks the sheet first, so no second marker is written.
export function RolloverRetry({ id }: { id: string }) {
  const [pending, setPending, isBusy] = usePending();
  const router = useRouter();
  return (
    <Button
      disabled={pending}
      variant="outline"
      onClick={async () => {
        if (isBusy()) return;
        setPending(true);
        try {
          const result = await retrySheetRollover(id);
          if (result.ok) toast.success("Grokbot was asked again.");
          else toast.error(result.error ?? "Could not ask Grokbot again.");
          router.refresh();
        } catch {
          toast.error("Could not ask Grokbot again. Try once more.");
        } finally {
          setPending(false);
        }
      }}
    >
      {pending ? "Asking Grokbot…" : "Retry the sheet marker"}
    </Button>
  );
}
