"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { WorkflowDatabase } from "@/lib/workflow";
import { queueNotification } from "@/lib/notifications/deliver";
import { notifyBudgetRequest } from "@/lib/notifications/requests";
import { notifyLowBalance, notifyVoucherReleased } from "@/lib/notifications/events";
import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { toMoneyNumber } from "@/lib/money";
import { canPerform } from "@/lib/permissions";
import { REPEAT_MESSAGE, isRepeat, withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { createBudgetRequestSchema, editBudgetRequestSchema, reviewBudgetRequestSchema, type CreateBudgetRequestValues, type EditBudgetRequestValues } from "@/lib/validators/budget-request";
import type { ActionResult } from "@/lib/action-result";
import { getMessages } from "@/i18n/server";

function refresh(id?: string) {
  revalidatePath("/requests");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/requests/${id}`);
}

export async function createBudgetRequest(input: CreateBudgetRequestValues): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user) return { ok: false, error: m.signInRequest };
  const parsed = createBudgetRequestSchema.safeParse({ ...input, requester_name: user.full_name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m.checkForm };
  if (!(await withinLimit(`request:create:${user.id}`, 20, 60))) return { ok: false, error: m.tooMany };
  // A double-click or a slow connection must not create the same request twice.
  if (await isRepeat(user.id, "request:create", parsed.data)) return { ok: false, error: REPEAT_MESSAGE };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_budget_request", {
    p_fund_id: parsed.data.fund_id, p_name: user.full_name,
    p_amount: toMoneyNumber(parsed.data.amount), p_purpose: parsed.data.purpose,
  });
  if (error) return { ok: false, error: safeDbMessage(error) };
  queueNotification("budget.submitted", () => notifyBudgetRequest(data, "budget.submitted", user.id));
  refresh();
  return { ok: true, id: data };
}

export async function reviewBudgetRequest(input: z.input<typeof reviewBudgetRequestSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user || !canPerform(user.role, "request.review")) return { ok: false, error: m.onlyReview };
  const parsed = reviewBudgetRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m.checkReview };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_budget_request", { p_id: parsed.data.id, p_approve: parsed.data.approve, p_note: parsed.data.note });
  if (error) return { ok: false, error: safeDbMessage(error) };
  queueNotification("budget.reviewed", () => notifyBudgetRequest(parsed.data.id, "budget.reviewed", user.id));
  refresh(parsed.data.id);
  return { ok: true };
}

// The second step for a request that reaches the fund's approval limit: an independent approver.
export async function approveRequestAsApprover(input: z.input<typeof reviewBudgetRequestSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user || !(["approver", "admin"].includes(user.role) || (user.role === "custodian" && user.approvesFunds.length > 0))) return { ok: false, error: m.onlyApprover };
  const parsed = reviewBudgetRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m.checkReview };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("approve_request_as_approver", { p_id: parsed.data.id, p_approve: parsed.data.approve, p_note: parsed.data.note || null });
  if (error) return { ok: false, error: safeDbMessage(error) };
  queueNotification("budget.reviewed", () => notifyBudgetRequest(parsed.data.id, "budget.reviewed", user.id));
  refresh(parsed.data.id);
  return { ok: true };
}

export async function cancelBudgetRequest(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user) return { ok: false, error: m.signInCancel };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: m.notFound };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_budget_request", { p_id: id });
  if (error) return { ok: false, error: safeDbMessage(error) };
  queueNotification("budget.cancelled", () => notifyBudgetRequest(id, "budget.cancelled", user.id));
  refresh(id);
  return { ok: true };
}

// The custodian corrects the amount, purpose or fund before approving. The requester is told what changed.
export async function editBudgetRequest(input: EditBudgetRequestValues): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user || !canPerform(user.role, "request.review")) return { ok: false, error: m.onlyChange };
  const parsed = editBudgetRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? m.checkChanges };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("edit_budget_request", {
    p_id: parsed.data.id, p_amount: toMoneyNumber(parsed.data.amount), p_purpose: parsed.data.purpose,
    p_fund: parsed.data.fund_id, p_note: parsed.data.note || null,
  });
  if (error) return { ok: false, error: safeDbMessage(error) };
  const id = parsed.data.id;
  queueNotification("budget.edited", () => notifyBudgetRequest(id, "budget.edited", user.id));
  refresh(id);
  return { ok: true };
}

// One tap: approve the request, make its voucher and release the cash. Above the fund's per-transaction limit the
// request goes to the approver instead, and the same button releases it once they approve.
export async function approveAndReleaseRequest(input: { id: string; note?: string }): Promise<{ ok: true; voucherId: string | null } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  const m = (await getMessages()).requests.errors;
  if (!user || !canPerform(user.role, "voucher.release")) return { ok: false, error: m.onlyRelease };
  if (!z.uuid().safeParse(input.id).success) return { ok: false, error: m.notFound };
  const note = (input.note ?? "").trim().slice(0, 300);
  if (!(await withinLimit(`request:release:${user.id}`, 20, 60))) return { ok: false, error: m.tooManyAttempts };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const before = await db.from("budget_requests").select("status, fund_id").eq("id", input.id).maybeSingle();
  if (!before.data) return { ok: false, error: m.notFound };
  const lowBefore = await db.from("fund_balance_v").select("is_low").eq("fund_id", before.data.fund_id).maybeSingle();
  const { data: voucherId, error } = await db.rpc("approve_and_release_request", { p_id: input.id, p_note: note || null });
  if (error) return { ok: false, error: safeDbMessage(error) };
  const id = input.id;
  if (voucherId) {
    const fundId = before.data.fund_id;
    if (before.data.status === "submitted") queueNotification("budget.reviewed", () => notifyBudgetRequest(id, "budget.reviewed", user.id));
    queueNotification("budget.voucher_created", () => notifyBudgetRequest(id, "budget.voucher_created", user.id));
    queueNotification("voucher.released", () => notifyVoucherReleased(voucherId, user.id));
    const lowAfter = await db.from("fund_balance_v").select("is_low").eq("fund_id", fundId).maybeSingle();
    if (lowAfter.data?.is_low && !lowBefore.data?.is_low) queueNotification("fund.low_balance", () => notifyLowBalance(fundId));
    revalidatePath("/vouchers");
    revalidatePath(`/vouchers/${voucherId}`);
  } else if (before.data.status === "submitted") {
    // above the per-transaction limit: the approver is asked (bell, email and Telegram)
    queueNotification("budget.reviewed", () => notifyBudgetRequest(id, "budget.reviewed", user.id));
  }
  refresh(id);
  return { ok: true, voucherId: voucherId ?? null };
}
