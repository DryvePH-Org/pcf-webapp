"use server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { safeDbMessage } from "@/lib/db-error";
import { isRepeat, REPEAT_MESSAGE } from "@/lib/rate-limit";
import { actionError, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth";
import { queueNotification } from "@/lib/notifications/deliver";
import {
  notifyReplenishmentApproved,
  notifyReplenishmentClosed,
  notifyReplenishmentRejected,
  notifyReplenishmentSubmitted,
} from "@/lib/notifications/events";
import { canPerform } from "@/lib/permissions";
import { isPositiveMoney, toMoneyNumber } from "@/lib/money";
import { text } from "@/lib/validators/text";
import { createClient } from "@/lib/supabase/server";
import {
  createReplenishmentSchema,
  removeReplenishmentVouchersSchema,
  replenishmentIdSchema,
  replenishmentReviewSchema,
  type CreateReplenishmentValues,
  type ReplenishmentReviewValues,
} from "@/lib/validators/replenishment";

export type CreateReplenishmentResult =
  // added: the vouchers joined the request already waiting for Accounting
  | { ok: true; id: string; added: boolean }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

function validationError(error: z.ZodError): ActionResult {
  const fieldErrors = z.flattenError(error).fieldErrors as Record<
    string,
    string[]
  >;
  return actionError("Check the highlighted fields.", fieldErrors);
}

function createValidationError(
  error: z.ZodError,
): CreateReplenishmentResult {
  const fieldErrors = z.flattenError(error).fieldErrors as Record<
    string,
    string[]
  >;
  return {
    ok: false,
    error: "Check the highlighted fields.",
    fieldErrors,
  };
}

function revalidateReplenishment(id?: string) {
  revalidatePath("/replenishments");
  if (id) revalidatePath(`/replenishments/${id}`);
  revalidatePath("/vouchers");
  revalidatePath("/dashboard");
  revalidatePath("/liquidations", "layout");
  revalidatePath("/requests", "layout");
}

export async function createReplenishment(
  input: CreateReplenishmentValues,
): Promise<CreateReplenishmentResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to create a replenishment." };
  if (!canPerform(user.role, "replenishment.create")) {
    return {
      ok: false,
      error: "Only custodians and administrators can create replenishments.",
    };
  }

  const parsed = createReplenishmentSchema.safeParse(input);
  if (!parsed.success) return createValidationError(parsed.error);

  if (await isRepeat(user.id, "replenishment:create", parsed.data)) {
    return { ok: false, error: REPEAT_MESSAGE };
  }

  const supabase = await createClient();
  const open = await openReplenishment(supabase, parsed.data.fund_id);
  const { data, error } = await supabase.rpc("create_replenishment", {
    p_fund_id: parsed.data.fund_id,
    p_voucher_ids: parsed.data.voucher_ids,
  });
  if (error) return { ok: false, error: safeDbMessage(error) };

  // there is no draft: the request goes to Accounting as soon as it is prepared
  const id = data as string;
  const added = open?.id === id;
  queueNotification("replenishment.submitted", () =>
    notifyReplenishmentSubmitted(id, user.id, { added }),
  );
  revalidateReplenishment(id);
  return { ok: true, id, added };
}

// The fund's request Accounting has not reviewed yet; new vouchers join it instead of starting another.
async function openReplenishment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  fundId: string,
): Promise<{ id: string; request_no: string } | null> {
  const { data } = await supabase
    .from("replenishments")
    .select("id, request_no")
    .eq("fund_id", fundId)
    .in("status", ["draft", "submitted"])
    .order("created_at")
    .order("request_no")
    .limit(1)
    .maybeSingle();
  return data;
}

export type ReplenishmentCandidate = {
  voucher_id: string;
  pcv_number: string;
  payee: string;
  voucher_date: string;
  total_spent: string;
};

// The vouchers of a fund that are ready to be refilled, so the custodian chooses where the request ends.
export async function listReplenishmentCandidates(
  fundId: string,
): Promise<
  | { ok: true; vouchers: ReplenishmentCandidate[]; openRequestNo: string | null }
  | { ok: false; error: string }
> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to create a replenishment." };
  if (!canPerform(user.role, "replenishment.create")) {
    return { ok: false, error: "Only custodians and administrators can create replenishments." };
  }
  const parsed = replenishmentIdSchema.safeParse(fundId);
  if (!parsed.success) return { ok: false, error: "Choose a fund." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("replenishment_candidates", { p_fund_id: parsed.data });
  if (error) return { ok: false, error: safeDbMessage(error) };
  const open = await openReplenishment(supabase, parsed.data);
  return {
    ok: true,
    openRequestNo: open?.request_no ?? null,
    vouchers: (data ?? []).map((row) => ({
      voucher_id: row.voucher_id,
      pcv_number: row.pcv_number,
      payee: row.payee,
      voucher_date: row.voucher_date,
      total_spent: Number(row.total_spent).toFixed(2),
    })),
  };
}

// Takes vouchers out of a request Accounting has not reviewed yet; they wait for the next replenishment.
export async function removeReplenishmentVouchers(
  replenishmentId: string,
  voucherIds: string[],
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return actionError("Sign in to change replenishments.");
  if (!canPerform(user.role, "replenishment.submit")) {
    return actionError("Only custodians and administrators can change a replenishment.");
  }
  const parsed = removeReplenishmentVouchersSchema.safeParse({
    replenishment_id: replenishmentId,
    voucher_ids: voucherIds,
  });
  if (!parsed.success) return validationError(parsed.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_replenishment_vouchers", {
    p_id: parsed.data.replenishment_id,
    p_voucher_ids: parsed.data.voucher_ids,
  });
  if (error) return actionError(safeDbMessage(error));

  revalidateReplenishment(parsed.data.replenishment_id);
  return { ok: true };
}

export async function submitReplenishment(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return actionError("Sign in to submit replenishments.");
  if (!canPerform(user.role, "replenishment.submit")) {
    return actionError("Only custodians and administrators can submit.");
  }

  const parsedId = replenishmentIdSchema.safeParse(id);
  if (!parsedId.success) return actionError("Replenishment not found.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_replenishment", {
    p_id: parsedId.data,
  });
  if (error) return actionError(safeDbMessage(error));

  const submittedId = parsedId.data;
  queueNotification("replenishment.submitted", () =>
    notifyReplenishmentSubmitted(submittedId, user.id),
  );
  revalidateReplenishment(parsedId.data);
  return { ok: true };
}

export async function reviewReplenishment(
  input: ReplenishmentReviewValues,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return actionError("Sign in to review replenishments.");
  if (!canPerform(user.role, "replenishment.review")) {
    return actionError("Only accounting and administrators can review.");
  }

  const parsed = replenishmentReviewSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  if (parsed.data.approve) {
    const { unencodedLiquidations, waitingMessage } = await import("@/lib/sheets/encoding");
    const waiting = await unencodedLiquidations(parsed.data.replenishment_id);
    if (waiting.length) return actionError(waitingMessage(waiting));
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_replenishment", {
    p_id: parsed.data.replenishment_id,
    p_approve: parsed.data.approve,
    p_note: parsed.data.note || undefined,
  });
  if (error) return actionError(safeDbMessage(error));

  const reviewedId = parsed.data.replenishment_id;
  const approved = parsed.data.approve;
  queueNotification(
    approved ? "replenishment.approved" : "replenishment.rejected",
    async () => {
      if (!approved) return notifyReplenishmentRejected(reviewedId, user.id);
      await notifyReplenishmentApproved(reviewedId, user.id);
      // the approver can approve straight from Telegram
      const { askApproversOnTelegram } = await import("@/lib/telegram/approvals");
      await askApproversOnTelegram(reviewedId);
    },
  );
  revalidateReplenishment(parsed.data.replenishment_id);
  return { ok: true };
}

const handoverSchema = z.object({
  handedOverOn: z.iso.date("Choose the day the cash was handed over."),
  amount: z.string().trim().refine(isPositiveMoney, "Enter the amount handed over, greater than zero with at most two decimals."),
  note: text({ max: 300 }),
});

// Accounting confirms the cash really changed hands: the day it did, and how much.
export async function closeReplenishment(id: string, input: z.input<typeof handoverSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return actionError("Sign in to close replenishments.");
  if (!canPerform(user.role, "replenishment.close")) {
    return actionError("Only accounting and administrators can close.");
  }

  const parsedId = replenishmentIdSchema.safeParse(id);
  if (!parsedId.success) return actionError("Replenishment not found.");
  const parsed = handoverSchema.safeParse(input);
  if (!parsed.success) return actionError(parsed.error.issues[0]?.message ?? "Check the handover details.");

  const supabase = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await supabase.rpc("close_replenishment_with_handover", {
    p_id: parsedId.data,
    p_on: parsed.data.handedOverOn,
    p_amount: toMoneyNumber(parsed.data.amount),
    p_note: parsed.data.note || null,
  });
  if (error) return actionError(safeDbMessage(error));

  const {syncSheetRollover}=await import("@/lib/sheets/sync-rollover");
  await syncSheetRollover(parsedId.data);
  const closedId = parsedId.data;
  queueNotification("replenishment.closed", () =>
    notifyReplenishmentClosed(closedId, user.id),
  );
  revalidateReplenishment(parsedId.data);
  return { ok: true };
}

export async function approveReplenishment(id:string, approve:boolean, note:string = ""):Promise<ActionResult> {
  const user=await getCurrentUser();
  // a custodian who is also the approver of a fund approves there; the database checks the fund
  if(!user||!(["admin","approver"].includes(user.role)||(user.role==="custodian"&&user.approvesFunds.length>0)))return actionError("Approver access required.");
  const parsed=replenishmentReviewSchema.safeParse({replenishment_id:id,approve,note});
  if(!parsed.success)return validationError(parsed.error);
  if (approve) {
    const { unencodedLiquidations, waitingMessage } = await import("@/lib/sheets/encoding");
    const waiting = await unencodedLiquidations(id);
    if (waiting.length) return actionError(waitingMessage(waiting));
  }
  const db=await createClient() as unknown as SupabaseClient<WorkflowDatabase>;
  const {error}=await db.rpc("approve_replenishment",{p_id:id,p_approve:approve,p_note:note||null});
  if(error)return actionError(safeDbMessage(error));
  if (approve) {
    const { syncSheetRollover } = await import("@/lib/sheets/sync-rollover");
    await syncSheetRollover(id);
  }
  queueNotification(approve?"replenishment.approved":"replenishment.rejected",()=>approve?notifyReplenishmentApproved(id,user.id):notifyReplenishmentRejected(id,user.id));
  revalidateReplenishment(id);
  return {ok:true};
}
