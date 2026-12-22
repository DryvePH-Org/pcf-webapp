"use server";
import { sheetCase } from "@/lib/sheet-case";
import { copyLiquidationReceipts } from "@/lib/receipt-drive";
import { queueNotification } from "@/lib/notifications/deliver";
import { notifyLiquidation } from "@/lib/notifications/liquidations";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Json } from "@/lib/database.types";
import { sheetsAdmin } from "@/lib/sheets/database";
import { grokbotFinancialEvent } from "@/lib/grokbot/contract";
import { currentTarget } from "@/lib/grokbot/tabs";
import { isGrokbotBook, targetEnvelope } from "@/lib/grokbot/targets";
import {
  dispatchGrokbot,
  queueGrokbotOperation,
  retryGrokbotOperation,
} from "@/lib/grokbot/delivery";
import { type ExpenseForSheet } from "@/lib/sheets/types";
import type { SheetsDatabase, SheetTab } from "@/lib/sheets/types";
import type { WorkflowDatabase } from "@/lib/workflow";
import { safeDbMessage } from "@/lib/db-error";
import { mayReviewOwner } from "@/lib/self-approval";
export async function previewSheetApproval(id: string) {
  const user = await getCurrentUser();
  if (
    !user ||
    !["custodian", "approver", "admin"].includes(user.role) ||
    !z.uuid().safeParse(id).success
  )
    return { ok: false as const, error: "Custodian access required." };
  const db = await createClient();
  const l = await db.from("liquidations").select("*").eq("id", id).single();
  // The owner can review her own only where her fund lets custodians approve their own.
  if (
    l.error ||
    !l.data ||
    !(await mayReviewOwner(db as unknown as SupabaseClient<WorkflowDatabase>, user, l.data.fund_id, l.data.owner_id))
  )
    return { ok: false as const, error: "Liquidation unavailable for review." };
  const access = await db.rpc("can_access_fund", { p_fund_id: l.data.fund_id });
  if (access.error || !access.data)
    return { ok: false as const, error: "This fund is not assigned to you." };
  const admin = sheetsAdmin();
  const existing = await admin
    .from("sheet_jobs")
    .select("*")
    .eq("liquidation_id", id)
    .maybeSingle();
  if (existing.error)
    return {
      ok: false as const,
      error: "Could not read the current Sheets delivery status.",
    };
  if (
    l.data.status !== "submitted" &&
    !(l.data.status === "approved" && existing.data)
  )
    return {
      ok: false as const,
      error:
        "Only submitted liquidations or pending sheet updates can be reviewed.",
    };
  try {
    // The fund's workbook: an assigned approver uses the filing custodian's; an administrator or a custodian of the
    // fund uses the workbook that is switched on for the fund (their own first, if the fund has more than one).
    const mayUseFundBook = user.role === "admin" || user.role === "custodian";
    let configs = admin.from("sheet_workbooks").select("*");
    configs = existing.data
      ? configs.eq("id", existing.data.book_id)
      : configs.eq("fund_id", l.data.fund_id).eq("enabled", true);
    if (!existing.data && user.role === "approver") configs = configs.eq("custodian_id", l.data.owner_id);
    const found = await configs;
    const books = found.data ?? [];
    const picked = books.find((book) => book.custodian_id === user.id) ?? (books.length === 1 ? books[0] : null);
    if (
      found.error ||
      !picked ||
      (!mayUseFundBook && picked.custodian_id !== (user.role === "approver" ? l.data.owner_id : user.id)) ||
      picked.fund_id !== l.data.fund_id ||
      !picked.enabled ||
      picked.active_sheet_id === null
    )
      throw new Error(
        "This fund's Google Sheet is not set up for approvals. Ask Accounting to check it under Google Sheets assignments.",
      );
    const w = { data: picked };
    if (!isGrokbotBook(w.data.id))
      throw new Error(
        "This workbook is not connected to a Grokbot yet. Configure it before approving this sheet update.",
      );
    // Each sheet has its own bot and its own allowed destination.
    const target = await currentTarget(w.data.id);
    if (
      w.data.spreadsheet_id !== target.spreadsheet_id ||
      w.data.active_sheet_id !== target.sheet_id
    )
      throw new Error(
        `This fund now uses the tab ${target.sheet_title}, but its settings still name another one. Ask an administrator to check Google Sheets assignments.`,
      );
    if (existing.data?.status === "synced")
      throw new Error(
        "This liquidation is already encoded. Refresh to view its report.",
      );
    if (
      existing.data &&
      !z.uuid().safeParse(existing.data.operation_id).success
    )
      throw new Error(
        "This earlier delivery needs reconciliation before migration to Grokbot. Ask an administrator to inspect its saved report.",
      );
    const pendingRollover = await admin
      .from("sheet_rollovers")
      .select("id")
      .eq("book_id", w.data.id)
      .eq("status", "pending")
      .limit(1);
    if (pendingRollover.error)
      throw new Error("Could not check whether a new sheet tab is being opened.");
    if (!existing.data && pendingRollover.data?.length)
      throw new Error(
        "Grokbot is opening a new sheet tab for a replenishment of this fund. Try again once that tab is ready.",
      );
    const items = await db
      .from("liquidation_items")
      .select("*")
      .eq("liquidation_id", id)
      .order("position");
    const cats = await db.from("categories").select("id,name");
    if (items.error || cats.error) throw new Error("Could not load expenses.");
    const flow = l.data as typeof l.data & {
      flow_version: number;
      receipt_review_revision: number;
      receipt_reviewed_by: string | null;
    };
    const newFlow = flow.flow_version === 2;
    const workflow = db as unknown as SupabaseClient<WorkflowDatabase>;
    const receipts = await workflow
      .from("liquidation_receipt_lines")
      .select("*")
      .eq("liquidation_id", id)
      .order("position");
    if (receipts.error)
      throw new Error("Could not load the custodian receipt review.");
    if (newFlow && !existing.data && flow.receipt_reviewed_by !== user.id)
      throw new Error(
        "Complete and save the expense review before preparing approval.",
      );
    const voucher = await db
      .from("vouchers")
      .select("*")
      .eq("id", l.data.voucher_id)
      .single();
    if (voucher.error) throw new Error("Could not read the voucher number.");
    const voucherNumber =
      (voucher.data as typeof voucher.data & { flow_version: number })
        .flow_version === 2
        ? (voucher.data.paper_pcv_number ?? "")
        : l.data.pcv_number;
    const legacyExpenses = (newFlow ? [] : (items.data ?? [])).map((item) => {
      const detail =
        (item as typeof item & { sheet_details?: Record<string, string> })
          .sheet_details ?? {};
      if (!detail.expense_date)
        throw new Error(
          `Enter the actual expense date for expense ${item.position}. Flag it for correction if needed.`,
        );
      return {
        id: item.id,
        expense_date: detail.expense_date,
        particulars: item.particulars,
        amount: Number(item.amount),
        category:
          detail.sheet_category ||
          (cats.data?.find((c) => c.id === item.category_id)?.name ?? ""),
        person: l.data.employee_name,
        supplier: detail.supplier ?? "",
        plate: detail.plate ?? "",
        receipt_number: detail.receipt_number ?? "",
        tin: detail.tin ?? "",
        address: detail.address ?? "",
        voucher: l.data.pcv_number,
        company: detail.company || (w.data.id === "dryve" ? "DRYVE" : "MAD"),
      };
    });
    const typedExpenses: ExpenseForSheet[] = newFlow
      ? (receipts.data ?? []).map((receipt) => ({
          id: receipt.id,
          expense_date: receipt.expense_date,
          particulars: receipt.particulars,
          amount: Number(receipt.amount),
          category: receipt.tag,
          person: l.data.employee_name,
          supplier: receipt.supplier,
          plate: receipt.plate,
          receipt_number: receipt.receipt_number,
          tin: receipt.tin,
          address: "",
          voucher: voucherNumber,
          company: receipt.company || (w.data.id === "dryve" ? "DRYVE" : "MAD"),
        }))
      : legacyExpenses;
    // The sheet gets everything in capitals, whatever was typed (the app keeps what was typed). The expense tag is left
    // as it is: it must match the sheet's own list.
    const expenses: ExpenseForSheet[] = typedExpenses.map((expense) => ({
      ...expense,
      particulars: sheetCase(expense.particulars),
      supplier: sheetCase(expense.supplier),
      person: sheetCase(expense.person),
      plate: sheetCase(expense.plate),
      receipt_number: sheetCase(expense.receipt_number),
      tin: sheetCase(expense.tin),
    }));
    if (
      newFlow &&
      Math.round(
        expenses.reduce((sum, expense) => sum + expense.amount, 0) * 100,
      ) !== Math.round(Number(l.data.total_spent) * 100)
    )
      throw new Error("Receipt entries do not match the requester total.");
    const formulaTags =
      (w.data.catalog as unknown as SheetTab[]).find(
        (tab) => tab.sheetId === w.data.active_sheet_id,
      )?.expenseTags ?? [];
    const customTags = expenses.filter(
      (expense) =>
        formulaTags.length && !formulaTags.includes(expense.category),
    );
    // A sheet whose expense type is a fixed dropdown (DRYVE) takes only types from its own list.
    if (target.layout.extraChecks.includes("expense_types_valid") && formulaTags.length) {
      const byName = new Map(formulaTags.map((tag) => [tag.trim().toUpperCase(), tag]));
      expenses.forEach((expense, index) => {
        const listed = byName.get(expense.category.trim().toUpperCase());
        if (!listed)
          throw new Error(
            `Choose an expense type from the sheet's list for receipt entry ${index + 1}. Save the review again.`,
          );
        expense.category = listed;
      });
    }
    const operation = existing.data?.operation_id ?? randomUUID();
    const received = Math.round(Number(l.data.amount_received) * 100);
    const spent = Math.round(Number(l.data.total_spent) * 100);
    const event = grokbotFinancialEvent.parse({
      protocol_version: "pcf.grokbot.v1",
      operation_id: operation,
      event: "pcf.liquidation.approved",
      target: targetEnvelope(target),
      liquidation_id: id,
      voucher_id: l.data.voucher_id,
      voucher_number: voucherNumber,
      requester_name: sheetCase(l.data.employee_name),
      department: sheetCase(l.data.department),
      filing_date: l.data.filing_date,
      custodian_approved_at: l.data.reviewed_at ?? new Date().toISOString(),
      custodian_id: user.id,
      amount_received: (received / 100).toFixed(2),
      total_spent: (spent / 100).toFixed(2),
      return_amount: (Math.max(received - spent, 0) / 100).toFixed(2),
      reimbursement_amount: (Math.max(spent - received, 0) / 100).toFixed(2),
      lines: expenses.map((expense) => ({
        entry_id: expense.id,
        particulars: expense.particulars,
        amount: expense.amount.toFixed(2),
        tag: expense.category,
        expense_date: expense.expense_date,
        supplier: expense.supplier,
        tin: expense.tin,
        receipt_number: expense.receipt_number,
        plate: expense.plate,
        ...(target.layout.companies.length ? { company: expense.company } : {}),
      })),
    });
    const tab = (w.data.catalog as unknown as SheetTab[]).find(
      (t) => t.sheetId === w.data.active_sheet_id,
    );
    const previewId = randomUUID();
    const summary = {
      review_revision: flow.receipt_review_revision,
      warning: customTags.length
        ? "Custom tags appear in the ledger and Accounting dashboard. Existing worksheet tag subtotals count their configured tags."
        : "",
      workbook: w.data.name,
      worksheet: tab?.title ?? String(w.data.active_sheet_id),
      expenses,
      total: expenses.reduce((s, i) => s + i.amount, 0),
      url: `https://docs.google.com/spreadsheets/d/${w.data.spreadsheet_id}/edit#gid=${w.data.active_sheet_id}`,
    };
    const saved = await admin.from("sheet_previews").insert({
      id: previewId,
      liquidation_id: id,
      reviewer_id: user.id,
      revision: l.data.revision,
      book_id: w.data.id,
      config_version: w.data.config_version,
      sheet_id: w.data.active_sheet_id,
      sheet_name: summary.worksheet,
      operation_id: operation,
      requests: event as unknown as Json,
      google_token: "grokbot.v1",
      summary: summary as unknown as Json,
      expires_at: new Date(Date.now() + 240000).toISOString(),
      created_at: new Date().toISOString(),
    });
    if (saved.error) throw new Error("Could not save update preview.");
    return {
      ok: true as const,
      id: previewId,
      summary,
      retry: Boolean(existing.data),
    };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Could not prepare the update.",
    };
  }
}
export async function confirmSheetApproval(previewId: string) {
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(previewId).success)
    return { ok: false, error: "Sign in first." };
  const admin = sheetsAdmin();
  const p = await admin
    .from("sheet_previews")
    .select("*")
    .eq("id", previewId)
    .single();
  if (
    p.error ||
    p.data.reviewer_id !== user.id ||
    Date.parse(p.data.expires_at) < Date.now()
  )
    return { ok: false, error: "Preview expired. Review the update again." };
  const db =
    (await createClient()) as unknown as SupabaseClient<SheetsDatabase>;
  let job = await admin
    .from("sheet_jobs")
    .select("*")
    .eq("liquidation_id", p.data.liquidation_id)
    .maybeSingle();
  if (job.data?.status === "synced")
    return {
      ok: true,
      status: "synced" as const,
      message: "Already delivered. View the saved report.",
    };
  if (job.data) {
    const w = await admin
      .from("sheet_workbooks")
      .select("*")
      .eq("id", p.data.book_id)
      .single();
    const owner = await admin.from("liquidations").select("owner_id").eq("id", p.data.liquidation_id).single();
    if (
      w.error ||
      owner.error ||
      (user.role !== "admin" && user.role !== "custodian" && w.data.custodian_id !== owner.data.owner_id) ||
      w.data.config_version !== p.data.config_version ||
      job.data.book_id !== p.data.book_id
    )
      return { ok: false, error: "Assignment changed. Review again." };
    const updated = await admin
      .from("sheet_jobs")
      .update({ preview_id: previewId })
      .eq("id", job.data.id);
    if (updated.error) return { ok: false, error: "Could not record retry." };
  } else {
    const approval = await db.rpc("approve_liquidation_with_sheet", {
      p_preview: previewId,
    });
    if (approval.error)
      return { ok: false, error: safeDbMessage(approval.error) };
    job = await admin
      .from("sheet_jobs")
      .select("*")
      .eq("id", approval.data)
      .single();
  }
  if (job.error || !job.data)
    return {
      ok: false,
      error: "Could not load the saved Sheets delivery. Refresh and try again.",
    };
  try {
    if (p.data.google_token !== "grokbot.v1")
      throw new Error(
        "Prepare a fresh Grokbot preview before retrying this delivery.",
      );
    const approved = await admin
      .from("liquidations")
      .select("reviewed_at")
      .eq("id", p.data.liquidation_id)
      .single();
    if (approved.error || !approved.data.reviewed_at)
      throw new Error("Could not verify saved custodian approval.");
    const event = grokbotFinancialEvent.parse({
      ...(p.data.requests as Record<string, Json>),
      custodian_approved_at: approved.data.reviewed_at,
    });
    queueNotification("drive:liquidation", () => copyLiquidationReceipts(p.data.liquidation_id).then(() => undefined));
    // the owner is told, as for a database-only fund, and the approver gets the finished advance to review
    const approvedId = p.data.liquidation_id;
    queueNotification("liquidation.reviewed", () => notifyLiquidation(approvedId, "liquidation.reviewed", user.id));
    queueNotification("approver.end_review", async () => {
      const { askApproverEndReview } = await import("@/lib/telegram/approvals");
      await askApproverEndReview(approvedId);
    });
    await queueGrokbotOperation({
      id: event.operation_id,
      kind: "liquidation_approved",
      payload: event,
      liquidationId: p.data.liquidation_id,
    });
    const delivery = await admin.from("sheet_jobs").update({
      error: null,
      attempts: job.data.attempts + 1,
      updated_at: new Date().toISOString(),
    }).eq("id", job.data.id).neq("status", "synced");
    if (delivery.error) throw new Error("Could not refresh the queued delivery status.");
    await retryGrokbotOperation(event.operation_id);
    await dispatchGrokbot();
    revalidatePath("/liquidations");
    revalidatePath("/accounting");
    return {
      ok: true,
      status: "pending" as const,
      message:
        "Liquidation approved. Grokbot encoding is queued. The saved report updates after verified completion.",
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Delivery unavailable";
    await admin
      .from("sheet_jobs")
      .update({
        status: "pending",
        error: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.data.id)
      .neq("status", "synced");
    revalidatePath("/liquidations");
    return {
      ok: true,
      status: "pending" as const,
      message:
        "Liquidation approved. Grokbot encoding is pending. Review the saved status before retrying.",
    };
  }
}
