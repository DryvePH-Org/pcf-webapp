"use client";

import { useState } from "react";
import { useGuardedTransition } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { CircleCheck, Lock, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { celebrate } from "@/components/chewy/celebrate";

import {
  approveReplenishment,
  closeReplenishment,
  reviewReplenishment,
  submitReplenishment,
} from "@/actions/replenishments";
import { HandoverDialog } from "@/components/replenishments/handover-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ReasonDialog } from "@/components/shared/reason-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ActionResult } from "@/lib/action-result";
import { canPerform, type Role } from "@/lib/permissions";
import type { ReplenishmentStatus } from "@/lib/replenishment-status";

type DialogKind = "submit" | "approve" | "reject" | "close";

export function ReplenishmentActions({
  replenishment,
  today,
  viewer,
  opensSheetTab = false,
}: {
  // the fund writes to a Google Sheet, so the approver's approval opens the replenishment's own tab
  opensSheetTab?: boolean;
  replenishment: {
    id: string;
    status: ReplenishmentStatus;
    requested_by: string | null;
    reviewed_by?: string | null;
    approver_id?: string | null;
    total: string;
    created_at: string;
    // the approver's 24 hours: "Due in 5 h" or "Overdue 3 h"
    deadline?: string | null;
  };
  // today in Manila, worked out on the server (the handover day cannot be later than this)
  today: string;
  viewer: { id: string; role: Role };
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [pending, startTransition] = useGuardedTransition();

  const canSubmit =
    replenishment.status === "draft" &&
    canPerform(viewer.role, "replenishment.submit") &&
    (viewer.role === "admin" || replenishment.requested_by === viewer.id);
  const canReview =
    replenishment.status === "submitted" &&
    canPerform(viewer.role, "replenishment.review");
  const isApproverStage = replenishment.status === "accounting_approved";
  const canApproveStage =
    isApproverStage &&
    ["admin", "approver"].includes(viewer.role) &&
    ![replenishment.requested_by, replenishment.reviewed_by].includes(
      viewer.id,
    );
  const canRejectApproved =
    ["approved", "accounting_approved"].includes(replenishment.status) &&
    canPerform(viewer.role, "replenishment.review");
  const canClose =
    replenishment.status === "approved" &&
    canPerform(viewer.role, "replenishment.close") &&
    Boolean(replenishment.approver_id);

  const close = () => setDialog(null);

  function run(action: () => Promise<ActionResult>, successMessage: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        celebrate(successMessage);
        close();
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Something went wrong.",
        );
      }
    });
  }

  if (
    !canSubmit &&
    !canReview &&
    !canClose &&
    !canRejectApproved &&
    !canApproveStage
  )
    return null;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Actions</CardTitle>
          <CardDescription>
            {describeState(replenishment.status)}
            {replenishment.deadline ? (
              <span className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${replenishment.deadline.startsWith("Overdue") ? "bg-destructive/10 text-destructive" : "bg-amber-500/15 text-amber-700 dark:text-amber-400"}`}>
                Approver: {replenishment.deadline}
              </span>
            ) : null}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {canSubmit ? (
            <Button disabled={pending} onClick={() => setDialog("submit")}>
              <Send />
              Submit to accounting
            </Button>
          ) : null}

          {canReview || canApproveStage ? (
            <>
              <Button disabled={pending} onClick={() => setDialog("approve")}>
                <CircleCheck />
                Approve
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => setDialog("reject")}
              >
                <XCircle />
                Reject
              </Button>
            </>
          ) : null}

          {canRejectApproved ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => setDialog("reject")}
            >
              Reject and release vouchers
            </Button>
          ) : null}
          {canClose ? (
            <Button disabled={pending} onClick={() => setDialog("close")}>
              <Lock />
              Confirm cash handed to custodian
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {dialog === "submit" ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
          title="Submit this replenishment?"
          description="Accounting will review the request and its vouchers. You cannot add or remove vouchers after submitting."
          confirmLabel="Submit"
          pending={pending}
          onConfirm={() =>
            run(
              () => submitReplenishment(replenishment.id),
              "Replenishment submitted.",
            )
          }
        />
      ) : null}

      {dialog === "approve" ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
          title="Approve this replenishment?"
          description={
            isApproverStage
              ? `Authorize Accounting to hand the cash to the custodian. Cash changes only when Accounting confirms handover.${opensSheetTab ? " Grokbot also opens this replenishment's new tab in the Google Sheet; new expenses go there." : ""}`
              : "Send the reviewed request and vouchers to an independent Approver. Every replenishment requires this approval."
          }
          confirmLabel="Approve"
          pending={pending}
          onConfirm={() =>
            run(
              () =>
                isApproverStage
                  ? approveReplenishment(replenishment.id, true)
                  : reviewReplenishment({
                      replenishment_id: replenishment.id,
                      approve: true,
                      note: "",
                    }),
              isApproverStage
                ? "Approved for Accounting cash handover."
                : "Accounting review saved. Sent to Approver.",
            )
          }
        />
      ) : null}

      {dialog === "reject" ? (
        <ReasonDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
          title="Reject this replenishment"
          description="The vouchers go back to the pool so they can be bundled into a new request. Tell the custodian what needs to change."
          label="Reason for rejecting"
          placeholder="Example: totals do not match the attached receipts."
          confirmLabel="Reject replenishment"
          destructive
          pending={pending}
          onSubmit={(note) =>
            run(
              () =>
                canApproveStage
                  ? approveReplenishment(replenishment.id, false, note)
                  : reviewReplenishment({
                      replenishment_id: replenishment.id,
                      approve: false,
                      note,
                    }),
              "Replenishment rejected. Vouchers returned to the pool.",
            )
          }
        />
      ) : null}

      {dialog === "close" ? (
        <HandoverDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
          total={replenishment.total}
          today={today}
          prepared={replenishment.created_at.slice(0, 10)}
          pending={pending}
          onSubmit={(input) =>
            run(
              () => closeReplenishment(replenishment.id, input),
              "Replenishment closed. The fund is restored.",
            )
          }
        />
      ) : null}
    </>
  );
}

function describeState(status: ReplenishmentStatus) {
  switch (status) {
    case "draft":
      return "Prepared before requests went straight to Accounting. Submit it to send it to Accounting.";
    case "submitted":
      return "Waiting for accounting to review this request.";
    case "accounting_approved":
      return "Accounting reviewed the vouchers. Waiting for independent Approver approval.";
    case "approved":
      return "Approver approved. Accounting must confirm the actual cash handover.";
    case "rejected":
      return "Rejected. The vouchers were returned to the pool.";
    case "closed":
      return "Closed. The fund has been restored.";
  }
}
