"use client";

import { useState } from "react";
import { toast } from "sonner";

import { readSheetNow } from "@/actions/sheet-read";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

// Administrators and accounting. The answer arrives from Grokbot a little later; changes show on the Accounting page.
export function ReadSheetButton({ book }: { book: string }) {
  const [pending, setPending, isBusy] = usePending();
  const w = useMessages().accounting;
  const [asked, setAsked] = useState(false);
  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={async () => {
          if (isBusy()) return;
          setPending(true);
          try {
            const result = await readSheetNow(book);
            if (result.ok) {
              setAsked(true);
              toast.success(w.readAsked);
            } else toast.error(result.error);
          } catch {
            toast.error(w.readFailed);
          } finally {
            setPending(false);
          }
        }}
      >
        {pending ? w.readAsking : w.readNow}
      </Button>
      <p role="status" className="text-xs text-muted-foreground">
        {asked
          ? w.readAskedSay
          : w.readSay}
      </p>
    </div>
  );
}
