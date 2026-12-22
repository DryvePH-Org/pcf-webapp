import { z } from "zod";
import { GROKBOT_TARGETS, minSnapshotRows, targetForSpreadsheet, type GrokbotTarget } from "./targets";
import { parseMoney } from "@/lib/money";

const value = z.object({
  stringValue: z.string().max(10000).optional(),
  numberValue: z.number().finite().optional(),
  formulaValue: z.string().max(10000).optional(),
});
export const snapshotSchemaFor = (target: GrokbotTarget) => z.object({
  spreadsheet_id: z.literal(target.spreadsheet_id),
  sheet_id: z.literal(target.sheet_id),
  sheet_title: z.literal(target.sheet_title),
  grid: z
    .array(
      z
        .array(
          z.object({
            userEnteredValue: value.optional(),
            effectiveValue: value.optional(),
            formattedValue: z.string().max(10000).optional(),
          }),
        )
        .max(30),
    )
    .min(minSnapshotRows(target))
    .max(1000),
});

export function validateFinancialResult(
  payload: Record<string, unknown>,
  report: Record<string, unknown>,
) {
  // The operation's own target decides which sheet and which checks apply (Buying when none is named).
  const named = (payload.target as { spreadsheet_id?: string; sheet_id?: number } | undefined) ?? undefined;
  const sheet = named ? targetForSpreadsheet(String(named.spreadsheet_id)) : GROKBOT_TARGETS.buying;
  if (!sheet) return false;
  const target = { ...sheet, sheet_id: named ? named.sheet_id : GROKBOT_TARGETS.buying.sheet_id };
  if (!Number.isSafeInteger(target.sheet_id)) return false;
  const checks = report.checks as Record<string, unknown> | undefined;
  const required = [
    "amounts",
    "dates",
    "numbering",
    "running_balance",
    "summary_formulas",
    ...target.layout.extraChecks,
    "write_scope",
    "duplicate_free",
  ];
  if (
    report.verified !== true ||
    report.editor_account !== "admin.manilaautodisplay@gmail.com" ||
    report.spreadsheet_id !== target.spreadsheet_id ||
    report.sheet_id !== target.sheet_id ||
    // Staff may delete the audit tab; the routine then recreates it with a new ID.
    typeof report.audit_tab_id !== "number" ||
    !Number.isSafeInteger(report.audit_tab_id) ||
    report.audit_tab_id <= 0 ||
    report.audit_tab_id === target.sheet_id ||
    typeof report.audit_rows !== "string" ||
    !/^A\d+:V\d+$/.test(report.audit_rows) ||
    required.some((key) => checks?.[key] !== true)
  )
    return false;
  if (payload.source === "webapp-simulation")
    return (
      report.restored === true &&
      report.rows_written === 3 &&
      report.replenishment_number === 1 &&
      parseMoney(String(report.in_amount)) === 100000 &&
      parseMoney(String(report.out_amount)) === 20000 &&
      parseMoney(String(report.before_balance)) === 4000000 &&
      parseMoney(String(report.after_balance)) === 4080000 &&
      parseMoney(String(report.restored_balance)) === 4000000
    );
  const incoming = parseMoney(String(report.in_amount));
  const outgoing = parseMoney(String(report.out_amount));
  const before = signedMoney(report.before_balance);
  const after = signedMoney(report.after_balance);
  // A moved marker (phase 82) or a changed tab (phase 88) takes its old amount off the sheet as it adds the new one.
  const replacedMarker = payload.replaces_marker as { approved_amount?: unknown } | undefined;
  const adjustedTab = payload.adjusts_tab as { approved_amount?: unknown } | undefined;
  const replaced = replacedMarker ?? adjustedTab;
  const removed = replaced ? parseMoney(String(replaced.approved_amount)) : 0;
  if (
    incoming === null ||
    outgoing === null ||
    before === null ||
    after === null ||
    removed === null ||
    after !== before + incoming - outgoing - removed
  )
    return false;
  if (payload.event === "pcf.liquidation.approved")
    return (
      incoming === 0 &&
      outgoing === parseMoney(String(payload.total_spent)) &&
      report.rows_written === (payload.lines as unknown[]).length
    );
  if (
    outgoing !== 0 ||
    incoming !== parseMoney(String(payload.approved_amount)) ||
    report.rows_written !== 1 ||
    report.replenishment_number !== payload.replenishment_number
  )
    return false;
  const newTab = payload.new_tab as { sheet_title?: unknown } | undefined;
  if (newTab || adjustedTab) {
    // Written lines stay where they are, and the tab before the open one is never touched.
    if (checks?.previous_tab_unchanged !== true) return false;
    if (!newTab) return checks?.tab_adjusted === true;
    const opened = report.new_tab as { sheet_id?: unknown; sheet_title?: unknown } | undefined;
    return (
      checks?.new_tab_opened === true &&
      // the new tab starts at the balance the tab before it ends with
      signedMoney(report.opening_balance) === before &&
      opened?.sheet_title === newTab.sheet_title &&
      Number.isSafeInteger(opened?.sheet_id) &&
      Number(opened?.sheet_id) >= 0 &&
      Number(opened?.sheet_id) <= 2147483647 &&
      opened?.sheet_id !== target.sheet_id &&
      opened?.sheet_id !== report.audit_tab_id
    );
  }
  return (
    checks?.green_marker === true &&
    (!payload.covered_vouchers || checks?.marker_after_covered_lines === true) &&
    (!replacedMarker || checks?.marker_replaced === true)
  );
}

function signedMoney(value: unknown) {
  if (typeof value !== "string") return null;
  const negative = value.startsWith("-");
  const cents = parseMoney(negative ? value.slice(1) : value);
  return cents === null ? null : negative ? -cents : cents;
}
