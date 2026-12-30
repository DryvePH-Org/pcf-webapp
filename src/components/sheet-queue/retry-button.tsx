"use client";

import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { toast } from "sonner";

import { retrySheetJob } from "@/actions/sheet-queue";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { usePending } from "@/lib/use-single-flight";

export function RetryButton({ id, className }: { id: string; className?: string }) {
  const w = useMessages().sheets.queue;
  const router = useRouter();
  const [busy, setBusy, isBusy] = usePending();
  async function retry() {
    if (isBusy()) return;
    setBusy(true);
    try {
      const result = await retrySheetJob(id);
      if (result.ok) {
        toast.success(w.retried);
        router.refresh();
      } else toast.error(result.error);
    } catch {
      toast.error(w.retryFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button type="button" className={className} disabled={busy} onClick={() => void retry()}>
      <RotateCw className={busy ? "animate-spin" : undefined} />
      {busy ? w.retrying : w.retry}
    </Button>
  );
}
