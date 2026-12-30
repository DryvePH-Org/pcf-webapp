"use client";
import { SheetApprovalControl } from "@/components/sheets/approval-control";
import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { approveLiquidationReimbursement, recordLiquidationSettlement, reviewLiquidation } from "@/actions/liquidations";
import { formatPHP } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { mainButton, onHero, onHeroQuiet, sideButton } from "@/components/shared/glance";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { cn } from "@/lib/utils";
export function LiquidationActions({ id, canReview, canPrepareApproval = true, canApproveReimbursement, canSettle, kind, amount, solid = false }: { id: string; canReview: boolean; canPrepareApproval?: boolean; canApproveReimbursement: boolean; canSettle: boolean; kind: string; amount: string; /** they sit on the solid card */ solid?: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"approve" | "flag" | "settle" | "reimburse" | null>(null);
  const [pending, setPending, isBusy] = usePending();
  const [note, setNote] = useState("");
  async function perform(action: string, reason = "") {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = action === "settle" ? await recordLiquidationSettlement({ id, amount, note }) : action === "reimburse" ? await approveLiquidationReimbursement(id) : await reviewLiquidation({ id, approve: action === "approve", note: reason });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(action === "settle" ? "Actual cash settlement recorded" : action === "reimburse" ? "Additional reimbursement approved" : action === "approve" ? "Liquidation approved — cash is unchanged" : "Liquidation flagged for correction");
      setDialog(null); router.refresh();
    } catch { toast.error("Could not complete the action. Try again."); }
    finally { setPending(false); }
  }
  if (!canReview && !canSettle && !canApproveReimbursement) return null;
  const main = cn(mainButton, solid && onHero);
  const quiet = cn(sideButton, solid && onHeroQuiet);
  return <div className="space-y-3 print:hidden">
    {canSettle ? <div className="space-y-2"><Label htmlFor="settlement-note">Settlement note (optional)</Label><Textarea id="settlement-note" className={cn("min-h-11", solid && "bg-white text-[#121614] dark:bg-white")} rows={1} maxLength={300} value={note} onChange={e => setNote(e.target.value)} disabled={pending} /></div> : null}
    {canReview ? <section aria-label="Custodian review actions" className="flex flex-wrap items-start gap-2">
      {canPrepareApproval ? <SheetApprovalControl id={id} className={main} /> : <Button className={main} nativeButton={false} render={<a href="#receipt-review" />}>Review receipts and approve</Button>}
      <Button disabled={pending} variant={solid ? "outline" : "destructive"} className={quiet} onClick={() => setDialog("flag")}>Flag for correction</Button>
    </section> : null}
    {canApproveReimbursement || canSettle ? <div className="flex flex-wrap gap-2">
      {canApproveReimbursement ? <Button disabled={pending} className={main} onClick={() => setDialog("reimburse")}>Approve additional reimbursement</Button> : null}
      {canSettle ? <Button disabled={pending} className={main} onClick={() => setDialog("settle")}>{kind === "return" ? "Record cash received back" : "Record reimbursement paid"}</Button> : null}
    </div> : null}
    <ConfirmDialog open={dialog !== null && dialog !== "flag"} onOpenChange={open => { if (!open) setDialog(null); }} title={dialog === "settle" ? "Confirm actual cash movement" : dialog === "reimburse" ? "Approve additional reimbursement?" : "Approve liquidation?"} description={dialog === "settle" ? `Confirm ${formatPHP(amount)} has actually been ${kind === "return" ? "received back into the fund" : "paid to the employee"}. This changes expected cash and cannot be recorded twice.` : dialog === "reimburse" ? "This authorizes the additional payment. Cash changes only when a custodian records payment." : "Confirm that expenses and supporting documents match. This approval does not change cash."} confirmLabel={dialog === "settle" ? "Confirm cash recorded" : "Approve"} pending={pending} onConfirm={() => void perform(dialog ?? "approve")} />
    <ReasonDialog open={dialog === "flag"} onOpenChange={open => { if (!open) setDialog(null); }} title="Flag liquidation" description="Explain what the employee must correct." label="Reason" confirmLabel="Flag for correction" pending={pending} onSubmit={reason => void perform("flag", reason)} />
  </div>;
}
