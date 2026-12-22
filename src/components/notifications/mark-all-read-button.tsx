"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { markAllNotificationsRead } from "@/actions/notifications";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

export function MarkAllReadButton() {
  const router = useRouter();
  const [pending, setPending, isBusy] = usePending();
  const m = useMessages().shell;
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={async () => {
        if (isBusy()) return;
        setPending(true);
        try {
          const result = await markAllNotificationsRead();
          if (!result.ok) toast.error(result.error);
          else router.refresh();
        } catch {
          toast.error(m.couldNotUpdate);
        } finally {
          setPending(false);
        }
      }}
    >
      {m.markAllRead}
    </Button>
  );
}
