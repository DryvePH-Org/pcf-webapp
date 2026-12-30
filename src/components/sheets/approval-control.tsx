"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { confirmSheetApproval, previewSheetApproval } from "@/actions/sheet-approval";
import { celebrate } from "@/components/chewy/celebrate";
import { Facts, mainButton, Pill } from "@/components/shared/glance";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatPHP } from "@/lib/money";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

type Preview = Extract<Awaited<ReturnType<typeof previewSheetApproval>>, { ok: true }>;

/** Shows where a liquidation goes in the Google Sheet and every expense, then approves it or sends it again. */
export function SheetApprovalControl({ id, retry = false, className }: { id: string; retry?: boolean; className?: string }) {
  const w = useMessages().sheets.approve;
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pending, setPending, isBusy] = usePending();
  const [message, setMessage] = useState("");

  async function prepare() {
    if (isBusy()) return;
    setMessage("");
    setPending(true);
    try {
      const result = await previewSheetApproval(id);
      if (result.ok) setPreview(result);
      else setMessage(result.error);
    } catch {
      setMessage(w.loadFailed);
    } finally {
      setPending(false);
    }
  }

  async function confirm(previewId: string) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await confirmSheetApproval(previewId);
      if (!result.ok) setMessage(result.error ?? w.failed);
      else {
        if (result.status === "synced") celebrate(result.message);
        else toast.warning(result.message);
        setMessage(result.message ?? w.recorded);
        setPreview(null);
        router.refresh();
      }
    } catch {
      setMessage(w.interrupted);
    } finally {
      setPending(false);
    }
  }

  const summary = preview?.summary;
  return (
    <div className="space-y-2 print:hidden">
      <Button className={cn("h-auto min-h-11 max-w-full whitespace-normal", className)} disabled={pending} onClick={() => void prepare()}>
        {pending ? w.preparing : retry ? w.reviewRetry : w.review}
      </Button>
      <p role="status" className="text-sm">{message}</p>
      <ResponsiveDialog open={Boolean(preview)} onOpenChange={(open) => { if (!open && !pending) setPreview(null); }} title={w.title} description={w.description}>
        {preview && summary ? (
          <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
            {message ? <p role="alert" className="rounded-2xl bg-late-soft px-3.5 py-3 text-[15px] leading-snug font-medium text-late">{message}</p> : null}
            <div className="flex items-start gap-2.5 rounded-2xl bg-brand-soft p-3.5">
              <FileSpreadsheet aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-text" />
              <div className="min-w-0">
                <p className="text-[15px] leading-snug font-semibold">{summary.workbook}</p>
                <p className="text-sm">{summary.worksheet}</p>
                <a className="tap-link mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-text underline-offset-4 hover:underline" href={summary.url} target="_blank" rel="noreferrer">
                  {w.open}
                  <ArrowUpRight aria-hidden className="size-4" />
                </a>
              </div>
            </div>
            <ul className="grid gap-2">
              {summary.expenses.map((item) => (
                <li key={item.id} className="space-y-3 rounded-2xl bg-muted/60 p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[15px] leading-snug font-semibold">{item.particulars}</p>
                      <p className="text-[13px] text-muted-foreground">{item.expense_date}</p>
                    </div>
                    <span className="font-bold whitespace-nowrap tabular-nums">{formatPHP(item.amount)}</span>
                  </div>
                  <Pill tone="none">{item.category}</Pill>
                  <div className="lg:[&_dl]:grid-cols-2">
                    <Facts
                      facts={[
                        [w.person, item.person || w.none],
                        [w.supplier, item.supplier || w.none],
                        [w.receipt, item.receipt_number || w.none],
                        [w.tin, item.tin || w.none],
                        [w.voucher, item.voucher || "—"],
                        [w.company, item.company || "—"],
                        [w.plate, item.plate || "—"],
                        [w.address, item.address || w.none],
                      ]}
                    />
                  </div>
                </li>
              ))}
            </ul>
            {summary.warning ? <p className="rounded-2xl bg-wait-soft px-3.5 py-3 text-sm leading-snug text-wait">{summary.warning}</p> : null}
            <p className="flex justify-between gap-3 border-t pt-3 text-lg font-bold">
              <span>{w.total(summary.expenses.length)}</span>
              <span className="tabular-nums">{formatPHP(summary.total)}</span>
            </p>
            <Button className={cn(mainButton, "w-full")} disabled={pending} onClick={() => void confirm(preview.id)}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {pending ? w.updating : preview.retry ? w.confirmRetry : w.confirm}
            </Button>
            <p className="text-[13px] leading-snug text-muted-foreground">{w.safe}</p>
          </div>
        ) : null}
      </ResponsiveDialog>
    </div>
  );
}
