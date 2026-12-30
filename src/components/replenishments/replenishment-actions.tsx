"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, HandCoins, Send, XCircle } from "lucide-react";
import { toast } from "sonner";

import { approveReplenishment, closeReplenishment, reviewReplenishment, submitReplenishment } from "@/actions/replenishments";
import { celebrate } from "@/components/chewy/celebrate";
import { HandoverDialog } from "@/components/replenishments/handover-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { mainButton, onHero, onHeroQuiet, sideButton } from "@/components/shared/glance";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import type { ActionResult } from "@/lib/action-result";
import type { Turn } from "@/lib/replenishment-turn";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

type DialogKind = "submit" | "approve" | "reject" | "close";

/** The buttons of one replenishment, on the card that says what to do now. */
export function ReplenishmentActions({ id, total, prepared, today, turn, children }: {
  id: string;
  total: string;
  /** the day it was prepared */
  prepared: string;
  // today in Manila, worked out on the server (the handover day cannot be later than this)
  today: string;
  turn: Turn;
  /** more buttons at the end */
  children?: React.ReactNode;
}) {
  const w = useMessages().replenishments.act;
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [pending, startTransition] = useGuardedTransition();
  const close = () => setDialog(null);
  const main = cn(mainButton, turn.mine && onHero);
  const side = cn(sideButton, turn.mine && onHeroQuiet);

  function run(action: () => Promise<ActionResult>, done: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        celebrate(done);
        close();
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : w.failed);
      }
    });
  }

  const deciding = turn.review || turn.approve;
  if (!turn.mine && !turn.takeBack && !turn.edit) return null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {turn.submit ? <Button className={main} disabled={pending} onClick={() => setDialog("submit")}><Send />{w.submit}</Button> : null}
        {deciding ? <Button className={main} disabled={pending} onClick={() => setDialog("approve")}><CircleCheck />{w.approve}</Button> : null}
        {turn.handOver ? <Button className={main} disabled={pending} onClick={() => setDialog("close")}><HandCoins />{w.handOver}</Button> : null}
        {deciding ? (
          <Button variant="outline" className={side} disabled={pending} onClick={() => setDialog("reject")}><XCircle />{w.reject}</Button>
        ) : turn.takeBack ? (
          <Button variant="outline" className={side} disabled={pending} onClick={() => setDialog("reject")}>{w.takeBack}</Button>
        ) : null}
        {children}
      </div>

      {dialog === "submit" ? (
        <ConfirmDialog open onOpenChange={(open) => !open && close()} title={w.submitTitle} description={w.submitBody} confirmLabel={w.submitDo} pending={pending} onConfirm={() => run(() => submitReplenishment(id), w.submitted)} />
      ) : null}
      {dialog === "approve" ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && close()}
          title={w.approveTitle}
          description={turn.approve ? w.approveBody : w.reviewBody}
          confirmLabel={w.approve}
          pending={pending}
          onConfirm={() =>
            run(
              () => (turn.approve ? approveReplenishment(id, true) : reviewReplenishment({ replenishment_id: id, approve: true, note: "" })),
              turn.approve ? w.approved : w.reviewed,
            )
          }
        />
      ) : null}
      {dialog === "reject" ? (
        <ReasonDialog
          open
          onOpenChange={(open) => !open && close()}
          title={w.rejectTitle}
          description={w.rejectBody}
          label={w.rejectAsk}
          placeholder={w.rejectExample}
          confirmLabel={w.rejectDo}
          destructive
          pending={pending}
          onSubmit={(note) => run(() => (turn.approve ? approveReplenishment(id, false, note) : reviewReplenishment({ replenishment_id: id, approve: false, note })), w.rejected)}
        />
      ) : null}
      {dialog === "close" ? (
        <HandoverDialog open onOpenChange={(open) => !open && close()} total={total} today={today} prepared={prepared} pending={pending} onSubmit={(input) => run(() => closeReplenishment(id, input), w.closed)} />
      ) : null}
    </>
  );
}
