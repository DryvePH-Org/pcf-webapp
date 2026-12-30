"use client";

import Link from "@/components/shared/link";
import { useId, useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { celebrate } from "@/components/chewy/celebrate";
import { approveAndReleaseRequest, approveRequestAsApprover, cancelBudgetRequest, editBudgetRequest, reviewBudgetRequest } from "@/actions/budget-requests";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { OptionSelect } from "@/components/shared/option-select";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { formatPHP } from "@/lib/money";
import { mainButton, onHero, onHeroQuiet, sideButton } from "@/components/shared/glance";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/utils";

/** perTxnLimit: null when this person's approval is enough for any amount */
type Fund = { id: string; name: string; perTxnLimit: number | null };
type Dialog = "release" | "approve" | "reject" | "cancel" | "edit" | null;

export function RequestActions({ id, request, funds = [], canReview, canApproverReview = false, canCancel, canRelease, canPrepareByHand = false, solid = false }: {
  id: string;
  request: { amount: number; purpose: string; fund_id: string };
  // the funds the request can be moved to, with the most each can release without the approver
  funds?: Fund[];
  // the custodian's review of a submitted request (one tap: approve and release)
  canReview: boolean;
  // the approver's decision on a request above the per-transaction limit
  canApproverReview?: boolean;
  canCancel: boolean;
  // an approved request (cleared by the approver) waiting for its cash
  canRelease: boolean;
  // the old way, for an advance that needs more than one line: prepare the voucher form first
  canPrepareByHand?: boolean;
  /** they sit on the solid card */
  solid?: boolean;
}) {
  const m = useMessages().requests.actions;
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pending, setPending, isBusy] = usePending();
  const fund = funds.find(f => f.id === request.fund_id);
  const aboveLimit = fund && fund.perTxnLimit !== null ? request.amount > fund.perTxnLimit : false;

  async function run(work: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await work();
      if (!result.ok) { toast.error(result.error ?? m.updateFailed); return; }
      toast.success(success);
      setDialog(null); router.refresh();
    } catch { toast.error(m.updateFailedRetry); }
    finally { setPending(false); }
  }

  async function release() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await approveAndReleaseRequest({ id });
      if (!result.ok) { toast.error(result.error); return; }
      (result.voucherId ? celebrate : toast.success)(result.voucherId ? m.releasedDone : m.sentToApprover);
      setDialog(null);
      if (result.voucherId) router.push(`/vouchers/${result.voucherId}`);
      else router.refresh();
    } catch { toast.error(m.releaseFailed); }
    finally { setPending(false); }
  }

  const releaseLabel = canRelease ? m.releaseCash : aboveLimit ? m.approveSend : m.approveRelease;
  const anyButton = canReview || canRelease || canApproverReview || canCancel || canPrepareByHand;
  const main = cn(mainButton, solid && onHero);
  const quiet = cn(sideButton, solid && onHeroQuiet);
  return (
    <>
    {anyButton ? (
    <div className="flex flex-wrap gap-2 print:hidden">
      {canReview || canRelease ? <Button className={main} onClick={() => setDialog("release")}>{releaseLabel}</Button> : null}
      {canReview ? <Button className={quiet} variant="outline" onClick={() => setDialog("edit")}>{m.edit}</Button> : null}
      {canApproverReview ? <Button className={main} onClick={() => setDialog("approve")}>{m.approve}</Button> : null}
      {canReview || canApproverReview ? <Button className={quiet} variant="outline" onClick={() => setDialog("reject")}>{m.reject}</Button> : null}
      {canCancel ? <Button className={quiet} variant="outline" onClick={() => setDialog("cancel")}>{m.cancel}</Button> : null}
      {canPrepareByHand ? <Button className={quiet} variant="ghost" nativeButton={false} render={<Link href={`/vouchers/new?request=${id}`} />}>{m.prepareByHand}</Button> : null}
    </div>
    ) : null}

      <ConfirmDialog
        open={dialog === "release"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title={canRelease ? m.releaseQ : aboveLimit ? m.approveSendQ : m.approveReleaseQ}
        description={
          canRelease || !aboveLimit
            ? m.releaseBody(formatPHP(request.amount))
            : m.aboveLimitBody(formatPHP(request.amount), formatPHP(fund?.perTxnLimit ?? 0))
        }
        confirmLabel={releaseLabel}
        pending={pending}
        onConfirm={() => void release()}
      />
      <ConfirmDialog
        open={dialog === "approve" || dialog === "cancel"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title={dialog === "cancel" ? m.cancelQ : m.approveQ}
        description={dialog === "cancel" ? m.cancelBody : m.approveBody}
        confirmLabel={dialog === "cancel" ? m.cancel : m.approve}
        pending={pending}
        onConfirm={() => void (dialog === "cancel"
          ? run(() => cancelBudgetRequest(id), m.cancelled)
          : run(() => approveRequestAsApprover({ id, approve: true, note: "" }), m.approved))}
      />
      <ReasonDialog
        open={dialog === "reject"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title={m.rejectTitle}
        description={m.rejectHint}
        label={m.reason}
        confirmLabel={m.reject}
        pending={pending}
        destructive
        onSubmit={note => void run(() => canApproverReview ? approveRequestAsApprover({ id, approve: false, note }) : reviewBudgetRequest({ id, approve: false, note }), m.rejected)}
      />
      {dialog === "edit" ? (
        <EditRequestDialog
          request={request}
          funds={funds}
          pending={pending}
          onClose={() => setDialog(null)}
          onSave={values => void run(() => editBudgetRequest({ id, ...values }), m.changed)}
        />
      ) : null}
    </>
  );
}

function EditRequestDialog({ request, funds, pending, onClose, onSave }: {
  request: { amount: number; purpose: string; fund_id: string };
  funds: Fund[];
  pending: boolean;
  onClose: () => void;
  onSave: (values: { amount: string; purpose: string; fund_id: string; note: string }) => void;
}) {
  const m = useMessages().requests.actions;
  const ids = { amount: useId(), purpose: useId(), fund: useId(), note: useId() };
  const [amount, setAmount] = useState(request.amount.toFixed(2));
  const [purpose, setPurpose] = useState(request.purpose);
  const [fundId, setFundId] = useState(request.fund_id);
  const [note, setNote] = useState("");
  const limit = funds.find(f => f.id === fundId)?.perTxnLimit ?? null;
  const above = limit !== null && Number(amount) > limit;
  return (
    <ResponsiveDialog open onOpenChange={open => { if (!open) onClose(); }} title={m.editTitle} description={m.editHint}>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={ids.amount}>{m.amount}</Label>
          <Input id={ids.amount} inputMode="decimal" value={amount} disabled={pending} onChange={event => setAmount(event.target.value)} />
          {above ? <p className="text-xs text-amber-700 dark:text-wait">{m.aboveLimit(formatPHP(limit ?? 0))}</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.purpose}>{m.purpose}</Label>
          <Textarea id={ids.purpose} rows={2} maxLength={300} value={purpose} disabled={pending} onChange={event => setPurpose(event.target.value)} />
        </div>
        {funds.length > 1 ? (
          <div className="space-y-2">
            <Label htmlFor={ids.fund}>{m.fund}</Label>
            <OptionSelect id={ids.fund} options={funds.map(f => ({ value: f.id, label: f.name }))} value={fundId} onValueChange={setFundId} disabled={pending} />
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor={ids.note}>{m.why}</Label>
          <Input id={ids.note} maxLength={300} value={note} disabled={pending} placeholder={m.whyPlaceholder} onChange={event => setNote(event.target.value)} />
        </div>
      </div>
      <div className="-mx-4 -mb-4 mt-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>{m.close}</Button>
        <Button type="button" disabled={pending} onClick={() => onSave({ amount, purpose, fund_id: fundId, note })}>{pending ? m.saving : m.save}</Button>
      </div>
    </ResponsiveDialog>
  );
}
