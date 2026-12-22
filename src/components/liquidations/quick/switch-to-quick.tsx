"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { setEntryMode } from "@/actions/quick-liquidation";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

// Shown above the normal form: open this draft in Quick Liquidation instead. What is saved comes along.
export function SwitchToQuick({ id }: { id: string }) {
  const router = useRouter();
  const m = useMessages().quick;
  const [pending, setPending, isBusy] = usePending();
  return (
    <div className="flex justify-end print:hidden">
      <button
        type="button"
        disabled={pending}
        className="tap-link text-sm text-muted-foreground underline underline-offset-4"
        onClick={async () => {
          if (isBusy()) return;
          setPending(true);
          try {
            const result = await setEntryMode(id, "quick");
            if (!result.ok) return void toast.error(result.error);
            toast(m.switched);
            router.refresh();
          } finally {
            setPending(false);
          }
        }}
      >
        {m.useQuick}
      </button>
    </div>
  );
}
