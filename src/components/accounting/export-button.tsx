"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
export function AccountingExportButton({
  url,
  disabled = false,
  className,
}: {
  url: string;
  className?: string;
  disabled?: boolean;
}) {
  const w = useMessages().accounting;
  const [pending, setPending] = useState(false);
  async function exportRows() {
    setPending(true);
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error ?? w.exportFailed);
      }
      const object = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = object;
      link.download = "accounting-expenses.csv";
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(object);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : w.exportFailed,
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <Button
      variant="outline"
      className={className}
      disabled={disabled || pending}
      onClick={() => void exportRows()}
    >
      {pending ? <Loader2 className="animate-spin" /> : <Download />}
      {pending ? w.exporting : w.exportCsv}
    </Button>
  );
}
