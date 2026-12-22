import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { validateFinancialResult } from "@/lib/grokbot/results";
import { summarizeReport } from "@/lib/grokbot/report-summary";
import { GROKBOT_TARGETS } from "@/lib/grokbot/targets";

// The bots copy the example report of their routine. If the app would refuse that example, the first
// new tab of a fund would end in an error, so the example is checked against the real rules.
describe.each(Object.entries(GROKBOT_TARGETS))("the %s routine", (_book, target) => {
  const routine = readFileSync(target.routine, "utf8");
  const section = routine.slice(routine.indexOf("### 6.3 "), routine.indexOf("### 6.4 "));
  const example = JSON.parse(section.match(/```json\n([\s\S]*?)```/)![1]);

  it("shows a new-tab report the app accepts", () => {
    const { spreadsheet_id, sheet_id, sheet_title } = target;
    const payload = {
      event: "pcf.replenishment.approved",
      target: { spreadsheet_id, sheet_id, sheet_title },
      approved_amount: example.in_amount,
      replenishment_number: example.replenishment_number,
      covered_vouchers: ["X-0001"],
      covered_tabs: [{ sheet_id, sheet_title }],
      new_tab: { sheet_title: example.new_tab.sheet_title },
    };
    const usual = JSON.parse(routine.slice(routine.indexOf("## 9. ")).match(/```json\n([\s\S]*?)```/)![1]).report;
    const report = { ...usual, ...example, checks: { ...usual.checks, ...example.checks } };
    expect(validateFinancialResult(payload, report)).toBe(true);
    expect(summarizeReport(report)).toMatchObject({ tab: "opened", ranges: example.ranges });
    expect(summarizeReport(report).sheetRows.length).toBeGreaterThan(1);
    expect(validateFinancialResult(payload, { ...report, checks: usual.checks })).toBe(false);
  });

  it("has the version of the new tabs and names the ways a job can go", () => {
    expect(routine).toContain("**Routine version: 2026-12-22.2 ");
    for (const field of ["`new_tab`", "`adjusts_tab`", "`covered_tabs`", "`replaces_marker`"]) expect(routine).toContain(field);
  });
});
