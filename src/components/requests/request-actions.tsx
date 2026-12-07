"use client";

import Link from "next/link";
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
import { ActionBar } from "@/components/shared/action-bar";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { OptionSelect } from "@/components/shared/option-select";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { formatPHP } from "@/lib/money";

type Fund = { id: string; name: string; perTxnLimit: number };
type Dialog = "release" | "approve" | "reject" | "cancel" | "edit" | null;

export function RequestActions({ id, request, funds = [], canReview, canApproverReview = false, canCancel, canRelease, canPrepareByHand = false }: {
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
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [pending, setPending, isBusy] = usePending();
  const fund = funds.find(f => f.id === request.fund_id);
  const aboveLimit = fund ? request.amount > fund.perTxnLimit : false;

  async function run(work: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await work();
      if (!result.ok) { toast.error(result.error ?? "Could not update the request."); return; }
      toast.success(success);
      setDialog(null); router.refresh();
    } catch { toast.error("Could not update the request. Try again."); }
    finally { setPending(false); }
  }

  async function release() {
    if (isBusy()) return;
    setPending(true);
    try {
      const result = await approveAndReleaseRequest({ id });
      if (!result.ok) { toast.error(result.error); return; }
      (result.voucherId ? celebrate : toast.success)(result.voucherId ? "Approved and released. The voucher was made by itself." : "Approved. It is above the fund's limit, so the approver was asked on Telegram.");
      setDialog(null);
      if (result.voucherId) router.push(`/vouchers/${result.voucherId}`);
      else router.refresh();
    } catch { toast.error("Could not release the cash. Try again."); }
    finally { setPending(false); }
  }

  const releaseLabel = canRelease ? "Release cash" : aboveLimit ? "Approve and send to approver" : "Approve and release cash";
  const anyButton = canReview || canRelease || canApproverReview || canCancel || canPrepareByHand;
  return (
    <>
    {anyButton ? (
    <ActionBar className="flex flex-wrap gap-2">
      {canReview || canRelease ? <Button className="h-11" onClick={() => setDialog("release")}>{releaseLabel}</Button> : null}
      {canReview ? <Button className="h-11" variant="outline" onClick={() => setDialog("edit")}>Edit request</Button> : null}
      {canApproverReview ? <Button className="h-11" onClick={() => setDialog("approve")}>Approve request</Button> : null}
      {canReview || canApproverReview ? <Button className="h-11" variant="outline" onClick={() => setDialog("reject")}>Reject request</Button> : null}
      {canCancel ? <Button className="h-11" variant="outline" onClick={() => setDialog("cancel")}>Cancel request</Button> : null}
      {canPrepareByHand ? <Button className="h-11" variant="ghost" nativeButton={false} render={<Link href={`/vouchers/new?request=${id}`} />}>Prepare the voucher by hand</Button> : null}
    </ActionBar>
    ) : null}

      <ConfirmDialog
        open={dialog === "release"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title={canRelease ? "Release the cash?" : aboveLimit ? "Approve and send to the approver?" : "Approve and release the cash?"}
        description={
          canRelease || !aboveLimit
            ? `${formatPHP(request.amount)} goes out now. The voucher is made by itself with the fund's next number, and the requester is told. The approver reviews it at the end.`
            : `${formatPHP(request.amount)} is above this fund's limit of ${formatPHP(fund?.perTxnLimit ?? 0)} for one release, so the approver approves it first (they get it on Telegram). Then you release it here with one tap.`
        }
        confirmLabel={releaseLabel}
        pending={pending}
        onConfirm={() => void release()}
      />
      <ConfirmDialog
        open={dialog === "approve" || dialog === "cancel"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title={dialog === "cancel" ? "Cancel budget request?" : "Approve budget request?"}
        description={dialog === "cancel" ? "The request will be retained in history. No voucher can be created from a cancelled request." : "This clears the request above the fund's limit. The custodian can then release the cash with one tap."}
        confirmLabel={dialog === "cancel" ? "Cancel request" : "Approve request"}
        pending={pending}
        onConfirm={() => void (dialog === "cancel"
          ? run(() => cancelBudgetRequest(id), "Request cancelled")
          : run(() => approveRequestAsApprover({ id, approve: true, note: "" }), "Request approved. The custodian can release it now."))}
      />
      <ReasonDialog
        open={dialog === "reject"}
        onOpenChange={open => { if (!open) setDialog(null); }}
        title="Reject budget request"
        description="The requester will see this reason."
        label="Reason"
        confirmLabel="Reject request"
        pending={pending}
        destructive
        onSubmit={note => void run(() => canApproverReview ? approveRequestAsApprover({ id, approve: false, note }) : reviewBudgetRequest({ id, approve: false, note }), "Request rejected")}
      />
      {dialog === "edit" ? (
        <EditRequestDialog
          request={request}
          funds={funds}
          pending={pending}
          onClose={() => setDialog(null)}
          onSave={values => void run(() => editBudgetRequest({ id, ...values }), "Request changed. The requester was told.")}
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
  const ids = { amount: useId(), purpose: useId(), fund: useId(), note: useId() };
  const [amount, setAmount] = useState(request.amount.toFixed(2));
  const [purpose, setPurpose] = useState(request.purpose);
  const [fundId, setFundId] = useState(request.fund_id);
  const [note, setNote] = useState("");
  const limit = funds.find(f => f.id === fundId)?.perTxnLimit;
  const above = limit !== undefined && Number(amount) > limit;
  return (
    <ResponsiveDialog open onOpenChange={open => { if (!open) onClose(); }} title="Edit request" description="Correct it before you approve. The requester is told what changed, and the original stays in the history.">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={ids.amount}>Amount</Label>
          <Input id={ids.amount} inputMode="decimal" value={amount} disabled={pending} onChange={event => setAmount(event.target.value)} />
          {above ? <p className="text-xs text-amber-700 dark:text-amber-400">Above this fund&apos;s limit of {formatPHP(limit ?? 0)} for one release: the approver approves it first.</p> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.purpose}>Purpose</Label>
          <Textarea id={ids.purpose} rows={2} maxLength={300} value={purpose} disabled={pending} onChange={event => setPurpose(event.target.value)} />
        </div>
        {funds.length > 1 ? (
          <div className="space-y-2">
            <Label htmlFor={ids.fund}>Fund</Label>
            <OptionSelect id={ids.fund} options={funds.map(f => ({ value: f.id, label: f.name }))} value={fundId} onValueChange={setFundId} disabled={pending} />
          </div>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor={ids.note}>Why (optional)</Label>
          <Input id={ids.note} maxLength={300} value={note} disabled={pending} placeholder="e.g. the price went up" onChange={event => setNote(event.target.value)} />
        </div>
      </div>
      <div className="-mx-4 -mb-4 mt-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="button" disabled={pending} onClick={() => onSave({ amount, purpose, fund_id: fundId, note })}>{pending ? "Saving..." : "Save changes"}</Button>
      </div>
    </ResponsiveDialog>
  );
}
