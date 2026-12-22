import { expect, it } from "vitest";
import { validateFinancialResult } from "@/lib/grokbot/results";
import { GROKBOT_BUYING_TARGET } from "@/lib/grokbot/contract";
const checks = Object.fromEntries(
  [
    "amounts",
    "dates",
    "numbering",
    "running_balance",
    "summary_formulas",
    "input_vat_preserved",
    "write_scope",
    "duplicate_free",
  ].map((name) => [name, true]),
);
const report = {
  verified: true,
  editor_account: "admin.manilaautodisplay@gmail.com",
  spreadsheet_id: GROKBOT_BUYING_TARGET.spreadsheet_id,
  sheet_id: GROKBOT_BUYING_TARGET.sheet_id,
  audit_tab_id: 2133354940,
  audit_rows: "A3:V5",
  checks,
  before_balance: "40000.00",
  after_balance: "39800.00",
  in_amount: "0.00",
  out_amount: "200.00",
  rows_written: 2,
};
const liquidation = {
  event: "pcf.liquidation.approved",
  total_spent: "200.00",
  lines: [{}, {}],
};
it("requires reconciled amounts, audit evidence, correct editor and every verification check", () => {
  expect(validateFinancialResult(liquidation, report)).toBe(true);
  for (const change of [
    { after_balance: "39900.00" },
    { out_amount: "100.00" },
    { rows_written: 1 },
    { editor_account: "another@example.com" },
    { sheet_id: 1 },
    { audit_rows: "" },
    { audit_tab_id: "2133354940" },
    { audit_tab_id: 0 },
    { audit_tab_id: GROKBOT_BUYING_TARGET.sheet_id },
    { checks: { ...checks, input_vat_preserved: false } },
  ])
    expect(validateFinancialResult(liquidation, { ...report, ...change })).toBe(
      false,
    );
});
it("accepts a recreated audit tab with a new numeric ID", () => {
  expect(validateFinancialResult(liquidation, { ...report, audit_tab_id: 987654321 })).toBe(true);
});
it("requires the approved replenishment number and green marker read-back", () => {
  const payload = {
    event: "pcf.replenishment.approved",
    approved_amount: "1000.00",
    replenishment_number: 1,
  };
  const replenishment = {
    ...report,
    after_balance: "41000.00",
    in_amount: "1000.00",
    out_amount: "0.00",
    rows_written: 1,
    replenishment_number: 1,
    checks: { ...checks, green_marker: true },
  };
  expect(validateFinancialResult(payload, replenishment)).toBe(true);
  expect(
    validateFinancialResult(payload, {
      ...replenishment,
      replenishment_number: 12,
    }),
  ).toBe(false);
  expect(validateFinancialResult(payload, { ...replenishment, checks })).toBe(
    false,
  );
});
it("requires restored ledger evidence for a webapp simulation", () => {
  const simulation = {
    ...report,
    rows_written: 3,
    replenishment_number: 1,
    in_amount: "1000.00",
    after_balance: "40800.00",
    restored: true,
    restored_balance: "40000.00",
  };
  expect(
    validateFinancialResult({ source: "webapp-simulation" }, simulation),
  ).toBe(true);
  expect(
    validateFinancialResult(
      { source: "webapp-simulation" },
      { ...simulation, restored: false },
    ),
  ).toBe(false);
});
it("requires the marker under its last covered line, and a moved marker reconciled against its old amount", () => {
  // Buying #15: REP-2026-0019 sent back at ₱32,879.50 and prepared again at ₱29,715.50.
  const payload = {
    event: "pcf.replenishment.approved",
    approved_amount: "29715.50",
    replenishment_number: 15,
    covered_vouchers: ["B-0062", "B-0085"],
    replaces_marker: { replenishment_number: 15, approved_amount: "32879.50" },
  };
  const moved = {
    ...report,
    before_balance: "37346.00",
    after_balance: "34182.00",
    in_amount: "29715.50",
    out_amount: "0.00",
    rows_written: 1,
    replenishment_number: 15,
    checks: { ...checks, green_marker: true, marker_after_covered_lines: true, marker_replaced: true },
  };
  expect(validateFinancialResult(payload, moved)).toBe(true);
  // the old amount must come off the balance
  expect(validateFinancialResult(payload, { ...moved, after_balance: "67061.50" })).toBe(false);
  expect(validateFinancialResult(payload, { ...moved, checks: { ...moved.checks, marker_replaced: false } })).toBe(false);
  expect(validateFinancialResult(payload, { ...moved, checks: { ...moved.checks, marker_after_covered_lines: false } })).toBe(false);
  // a new marker (nothing replaced) still needs to sit under its covered lines
  const fresh = { ...payload, replaces_marker: undefined };
  expect(validateFinancialResult(fresh, { ...moved, after_balance: "67061.50", checks: { ...moved.checks, marker_replaced: undefined } })).toBe(true);
});

it("accepts a new replenishment tab only when it continues the balance of the tab before it", () => {
  // the tab before ends at 8,250.00 and stays as it is; 31,000.00 comes in on the new tab
  const payload = {
    event: "pcf.replenishment.approved",
    approved_amount: "31000.00",
    replenishment_number: 16,
    covered_vouchers: ["B-0090"],
    covered_tabs: [{ sheet_id: GROKBOT_BUYING_TARGET.sheet_id, sheet_title: GROKBOT_BUYING_TARGET.sheet_title }],
    new_tab: { sheet_title: "PCF REPLENISHMENT #16 - DECEMBER 2026" },
  };
  const opened = {
    ...report,
    before_balance: "8250.00",
    opening_balance: "8250.00",
    after_balance: "39250.00",
    in_amount: "31000.00",
    out_amount: "0.00",
    rows_written: 1,
    replenishment_number: 16,
    new_tab: { sheet_id: 555, sheet_title: "PCF REPLENISHMENT #16 - DECEMBER 2026" },
    checks: { ...checks, new_tab_opened: true, previous_tab_unchanged: true },
  };
  expect(validateFinancialResult(payload, opened)).toBe(true);
  // a fund below zero forwards a negative balance
  expect(validateFinancialResult(payload, { ...opened, before_balance: "-18750.00", opening_balance: "-18750.00", after_balance: "12250.00" })).toBe(true);
  for (const change of [
    { opening_balance: "9000.00" },
    { opening_balance: undefined },
    { after_balance: "40000.00" },
    { new_tab: undefined },
    { new_tab: { ...opened.new_tab, sheet_title: "PCF REPLENISHMENT #16" } },
    { new_tab: { ...opened.new_tab, sheet_id: GROKBOT_BUYING_TARGET.sheet_id } },
    { new_tab: { ...opened.new_tab, sheet_id: report.audit_tab_id } },
    { replenishment_number: 15 },
    { checks: { ...opened.checks, new_tab_opened: false } },
    { checks: { ...opened.checks, previous_tab_unchanged: undefined } },
  ])
    expect(validateFinancialResult(payload, { ...opened, ...change }), JSON.stringify(change)).toBe(false);
  // the old way of reporting (a green marker in the same tab) does not pass for a job that opens a tab
  expect(validateFinancialResult(payload, { ...opened, new_tab: undefined, checks: { ...checks, green_marker: true, marker_after_covered_lines: true } })).toBe(false);
});
it("reconciles a changed tab against the cash it replaces", () => {
  const target = { ...GROKBOT_BUYING_TARGET, sheet_id: 555, sheet_title: "PCF REPLENISHMENT #16 - DECEMBER 2026" };
  const previous = { sheet_id: GROKBOT_BUYING_TARGET.sheet_id, sheet_title: GROKBOT_BUYING_TARGET.sheet_title };
  const payload = {
    event: "pcf.replenishment.approved",
    target,
    approved_amount: "30000.00",
    replenishment_number: 16,
    covered_vouchers: ["B-0090"],
    covered_tabs: [previous],
    adjusts_tab: { previous_sheet_id: previous.sheet_id, previous_sheet_title: previous.sheet_title, approved_amount: "31000.00" },
  };
  const adjusted = {
    ...report,
    sheet_id: 555,
    before_balance: "39250.00",
    after_balance: "38250.00",
    in_amount: "30000.00",
    out_amount: "0.00",
    rows_written: 1,
    replenishment_number: 16,
    checks: { ...checks, tab_adjusted: true, previous_tab_unchanged: true },
  };
  expect(validateFinancialResult(payload, adjusted)).toBe(true);
  expect(validateFinancialResult(payload, { ...adjusted, after_balance: "69250.00" })).toBe(false);
  expect(validateFinancialResult(payload, { ...adjusted, checks: { ...adjusted.checks, tab_adjusted: undefined } })).toBe(false);
  expect(validateFinancialResult(payload, { ...adjusted, checks: { ...adjusted.checks, previous_tab_unchanged: undefined } })).toBe(false);
  expect(validateFinancialResult(payload, { ...adjusted, sheet_id: GROKBOT_BUYING_TARGET.sheet_id })).toBe(false);
});
