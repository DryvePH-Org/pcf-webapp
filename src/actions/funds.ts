"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { safeDbMessage } from "@/lib/db-error";
import { isRepeat, REPEAT_MESSAGE } from "@/lib/rate-limit";
import { actionError, type ActionResult } from "@/lib/action-result";
import { getAdminUser, getCurrentUser } from "@/lib/auth";
import { parseMoney, toMoneyNumber } from "@/lib/money";
import { queueNotification } from "@/lib/notifications/deliver";
import { notifyFundAssignment } from "@/lib/notifications/events";
import { emailResyncedRequests } from "@/lib/notifications/requests";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";
import { saveFundSchema, type SaveFundInput } from "@/lib/validators/fund";

function validationError(error: z.ZodError): ActionResult {
  const fieldErrors = z.flattenError(error).fieldErrors as Record<
    string,
    string[]
  >;
  return actionError("Check the highlighted fields.", fieldErrors);
}

export async function saveFund(input: SaveFundInput): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) {
    return actionError("Only administrators can change fund settings.");
  }

  const parsed = saveFundSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);

  const { id, confirmAmountChange, custodian_ids, sheet_ledger, expense_tags, ...values } = parsed.data;
  if (!id && (await isRepeat(admin.id, "fund:create", parsed.data))) return actionError(REPEAT_MESSAGE);
  const wanted = [...new Set(custodian_ids)];
  const payload = {
    name: values.name,
    amount: toMoneyNumber(values.amount),
    per_txn_limit: toMoneyNumber(values.per_txn_limit),
    approval_threshold: toMoneyNumber(values.approval_threshold),
    low_balance_pct: values.low_balance_pct,
  };

  const supabase = await createClient();
  const workflow = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  let previous: string[] = [];
  let fundId = id;
  // How a fund keeps its ledger is chosen when it is created and cannot change (the database enforces it).
  let databaseOnly = !sheet_ledger;

  if (id) {
    const { data: current, error: readError } = await workflow
      .from("funds")
      .select("amount, sheet_ledger")
      .eq("id", id)
      .maybeSingle();

    if (readError) return actionError(safeDbMessage(readError));
    if (!current) return actionError("Fund not found.");
    databaseOnly = !current.sheet_ledger;

    const { data: links, error: linkError } = await supabase
      .from("fund_custodians")
      .select("custodian_id")
      .eq("fund_id", id);
    if (linkError) return actionError(safeDbMessage(linkError));
    previous = links.map((link) => link.custodian_id);

    const amountChanged =
      parseMoney(String(current.amount)) !== parseMoney(values.amount);
    if (amountChanged && !confirmAmountChange) {
      return actionError(
        "Confirm the fund amount change before saving. It recalculates expected cash.",
      );
    }

    const { error } = await supabase.from("funds").update(payload).eq("id", id);
    if (error) return actionError(safeDbMessage(error));
  } else {
    const { data: created, error } = await workflow
      .from("funds")
      .insert({ ...payload, sheet_ledger })
      .select("id")
      .single();
    if (error) return actionError(safeDbMessage(error));
    fundId = created.id;
  }

  const { error: custodianError } = await supabase.rpc("set_fund_custodians", {
    p_fund_id: fundId as string,
    p_custodian_ids: wanted,
  });
  if (custodianError) return actionError(safeDbMessage(custodianError));

  // A database-only fund keeps its own expense tag list (one per line).
  if (databaseOnly) {
    const tags = [...new Set(expense_tags.split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];
    const { error: tagError } = await workflow.rpc("set_fund_expense_tags", { p_fund: fundId as string, p_tags: tags });
    if (tagError) return actionError(safeDbMessage(tagError));
  }

  // Changing a fund's limits can send waiting requests back to their approver (the database does that itself);
  // email the approvers about them. Nothing is sent when no request moved.
  if (id) queueNotification("budget.needs_approver", () => emailResyncedRequests());

  const fundName = payload.name;
  const added = wanted.filter((userId) => !previous.includes(userId));
  const removed = previous.filter((userId) => !wanted.includes(userId));
  for (const userId of added) {
    queueNotification("fund.assignment_changed", () =>
      notifyFundAssignment({ userId, added: [fundName], removed: [], actorId: admin.id }),
    );
  }
  for (const userId of removed) {
    queueNotification("fund.assignment_changed", () =>
      notifyFundAssignment({ userId, added: [], removed: [fundName], actorId: admin.id }),
    );
  }

  revalidatePath("/admin/funds");
  return { ok: true };
}

const selfApprovalSchema = z.object({ fundId: z.uuid(), allowed: z.boolean() });
export async function setFundSelfApproval(input: z.input<typeof selfApprovalSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return actionError("Only administrators can change this setting.");
  const parsed = selfApprovalSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_fund_self_approval", { p_fund_id: parsed.data.fundId, p_allowed: parsed.data.allowed });
  if (error) return actionError(safeDbMessage(error));
  for (const path of ["/funds", "/requests", "/dashboard"]) revalidatePath(path);
  return { ok: true };
}

const assignApproversSchema = z.object({ fundId: z.uuid(), approverIds: z.array(z.uuid()).max(20) });
export async function assignFundApprovers(input: z.input<typeof assignApproversSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return actionError("Only administrators can assign approvers.");
  const parsed = assignApproversSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_fund_approvers", { p_fund_id: parsed.data.fundId, p_approver_ids: [...new Set(parsed.data.approverIds)] });
  if (error) return actionError(safeDbMessage(error));
  for (const path of ["/funds", "/admin/funds", "/dashboard", "/requests"]) revalidatePath(path);
  return { ok: true };
}

// Which custodians of this fund are also its approver. Each change is checked and audited by the database.
const custodianApproversSchema = z.object({ fundId: z.uuid(), custodianIds: z.array(z.uuid()).max(20) });
export async function setCustodianApprovers(input: z.input<typeof custodianApproversSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return actionError("Only administrators can change this setting.");
  const parsed = custodianApproversSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const { fundId, custodianIds } = parsed.data;
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const links = await db.from("fund_custodians").select("custodian_id, is_approver").eq("fund_id", fundId);
  if (links.error) return actionError(safeDbMessage(links.error));
  const held = links.data ?? [];
  if (custodianIds.some((id) => !held.some((link) => link.custodian_id === id))) return actionError("This person is not a custodian of this fund.");
  for (const link of held) {
    const allowed = custodianIds.includes(link.custodian_id);
    if (allowed === link.is_approver) continue;
    const { error } = await db.rpc("set_custodian_approver", { p_fund_id: fundId, p_custodian_id: link.custodian_id, p_allowed: allowed });
    if (error) return actionError(safeDbMessage(error));
  }
  for (const path of ["/funds", "/requests", "/advances", "/replenishments", "/dashboard"]) revalidatePath(path);
  return { ok: true };
}

const assignFundSchema = z.object({ fundId: z.uuid(), custodianIds: z.array(z.uuid()).max(20) });
export async function assignFundCustodians(input: z.input<typeof assignFundSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || !["admin", "accounting"].includes(user.role)) return actionError("Only accounting and administrators can assign custodians.");
  const parsed = assignFundSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  const db = await createClient();
  const { error } = await db.rpc("set_fund_custodians", { p_fund_id: parsed.data.fundId, p_custodian_ids: [...new Set(parsed.data.custodianIds)] });
  if (error) return actionError(safeDbMessage(error));
  for (const path of ["/funds", "/admin/funds", "/admin/users", "/dashboard", "/requests"]) revalidatePath(path);
  return { ok: true };
}
