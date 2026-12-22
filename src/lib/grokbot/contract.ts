import { z } from "zod";
import { isPositiveMoney, parseMoney } from "@/lib/money";
import { text } from "@/lib/validators/text";

import { GROKBOT_TARGETS, targetForSpreadsheet } from "./targets";

// The Buying sheet. Kept as its own export because most callers mean exactly this one.
export const GROKBOT_BUYING_TARGET = {
  spreadsheet_id: GROKBOT_TARGETS.buying.spreadsheet_id,
  sheet_id: GROKBOT_TARGETS.buying.sheet_id,
  sheet_title: GROKBOT_TARGETS.buying.sheet_title,
} as const;
// Google's numeric tab ID, and a tab's name.
const tabId = z.number().int().nonnegative().max(2147483647);
const tabTitle = text({ min: 1, max: 100 });
const money = z
  .string()
  .refine(
    isPositiveMoney,
    "Use a positive PHP amount with at most two decimals.",
  );
const nonnegativeMoney = z
  .string()
  .refine((value) => parseMoney(value) !== null);
const approvalTimestamp = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value).toISOString());
const line = z
  .object({
    entry_id: z.uuid(),
    particulars: text({ min: 1, max: 300 }),
    amount: money,
    tag: text({ min: 1, max: 150 }),
    expense_date: z.iso.date(),
    supplier: text({ max: 300 }),
    tin: text({ max: 100 }),
    receipt_number: text({ max: 100 }),
    plate: text({ max: 300 }),
    // Only sheets with a COMPANY column use it (DRYVE); it is checked against that sheet's list below.
    company: text({ max: 50 }).optional(),
  })
  .strict();
const common = {
  protocol_version: z.literal("pcf.grokbot.v1"),
  operation_id: z.uuid(),
  // Only the allowed spreadsheets (see targets.ts) can be named. The tab is checked by the database, which knows every tab a
  // replenishment opened (grokbot_tabs).
  target: z
    .object({
      spreadsheet_id: z.string().refine((id) => targetForSpreadsheet(id) !== null, "This spreadsheet has no Grokbot."),
      sheet_id: tabId,
      sheet_title: tabTitle,
    })
    .strict(),
};
export const grokbotFinancialEvent = z
  .discriminatedUnion("event", [
    z
      .object({
        ...common,
        event: z.literal("pcf.liquidation.approved"),
        liquidation_id: z.uuid(),
        voucher_id: z.uuid(),
        voucher_number: text({ max: 100 }),
        requester_name: text({ min: 1, max: 100 }),
        department: text({ max: 100 }),
        filing_date: z.iso.date(),
        custodian_approved_at: approvalTimestamp,
        custodian_id: z.uuid(),
        amount_received: money,
        total_spent: nonnegativeMoney,
        return_amount: nonnegativeMoney,
        reimbursement_amount: nonnegativeMoney,
        lines: z.array(line).max(40),
      })
      .strict(),
    z
      .object({
        ...common,
        event: z.literal("pcf.replenishment.approved"),
        replenishment_id: z.uuid(),
        replenishment_number: z.number().int().positive(),
        expected_previous_replenishment_number: z.number().int().nonnegative(),
        approved_amount: money,
        accounting_approved_at: approvalTimestamp,
        approver_approved_at: approvalTimestamp,
        accounting_id: z.uuid(),
        approver_id: z.uuid(),
        custodian_name: text({ min: 1, max: 100 }),
        approval_date: z.iso.date(),
        // The vouchers this replenishment refills (phase 82; older jobs have none).
        covered_vouchers: z.array(text({ min: 1, max: 100 })).min(1).max(100).optional(),
        // A request Accounting sent back after its marker was written: that marker is moved and its amount changed.
        replaces_marker: z
          .object({ replenishment_number: z.number().int().positive(), approved_amount: money })
          .strict()
          .optional(),
        // The tab to open for this replenishment, as a copy of the target tab (phase 88).
        new_tab: z.object({ sheet_title: tabTitle }).strict().optional(),
        // A request sent back after its tab was opened: that tab is the target, and it is changed instead.
        adjusts_tab: z
          .object({ previous_sheet_id: tabId, previous_sheet_title: tabTitle, approved_amount: money })
          .strict()
          .optional(),
        // The tabs their lines are in: lines stay where they were written, so older tabs can be among them.
        covered_tabs: z.array(z.object({ sheet_id: tabId, sheet_title: tabTitle }).strict()).min(1).max(100).optional(),
      })
      .strict(),
  ])
  .superRefine((event, context) => {
    if (event.event === "pcf.liquidation.approved") {
      const companies = targetForSpreadsheet(event.target.spreadsheet_id)?.layout.companies ?? [];
      for (const item of event.lines) {
        const company = item.company?.trim().toUpperCase() ?? "";
        if (companies.length ? !companies.includes(company) : company !== "")
          context.addIssue({
            code: "custom",
            message: companies.length
              ? `Choose a company for every expense (${companies.join(" or ")}).`
              : "This sheet has no company column.",
          });
      }
      const total = event.lines.reduce(
        (sum, item) => sum + (parseMoney(item.amount) ?? 0),
        0,
      );
      const received = parseMoney(event.amount_received) ?? 0;
      if (total !== parseMoney(event.total_spent))
        context.addIssue({
          code: "custom",
          message: "Expense lines must match actual spending.",
        });
      if (
        parseMoney(event.return_amount) !== Math.max(received - total, 0) ||
        parseMoney(event.reimbursement_amount) !== Math.max(total - received, 0)
      )
        context.addIssue({
          code: "custom",
          message: "Return and reimbursement amounts do not reconcile.",
        });
      if (
        new Set(event.lines.map((item) => item.entry_id)).size !==
        event.lines.length
      )
        context.addIssue({
          code: "custom",
          message: "Expense entry IDs must be unique.",
        });
    } else {
      if (
        event.replenishment_number !==
        event.expected_previous_replenishment_number + 1
      )
        context.addIssue({
          code: "custom",
          message:
            "Replenishment number must continue the target-tab sequence.",
        });
      if (event.accounting_id === event.approver_id)
        context.addIssue({
          code: "custom",
          message: "The accounting reviewer and approver must be independent.",
        });
      if (
        event.replaces_marker &&
        event.replaces_marker.replenishment_number !== event.replenishment_number
      )
        context.addIssue({
          code: "custom",
          message: "Only the marker with this replenishment's own number can be replaced.",
        });
      if (event.covered_vouchers && new Set(event.covered_vouchers).size !== event.covered_vouchers.length)
        context.addIssue({
          code: "custom",
          message: "Each covered voucher is named once.",
        });
      const ways = [event.new_tab, event.adjusts_tab, event.replaces_marker].filter(Boolean).length;
      if (ways > 1)
        context.addIssue({
          code: "custom",
          message: "A replenishment opens a tab, changes its tab or moves a marker, only one of them.",
        });
      if ((event.new_tab || event.adjusts_tab) && (!event.covered_vouchers || !event.covered_tabs))
        context.addIssue({
          code: "custom",
          message: "A replenishment tab needs the vouchers it refills and the tabs they are in.",
        });
    }
  });
