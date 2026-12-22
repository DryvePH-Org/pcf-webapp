import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, currentTarget } = vi.hoisted(() => ({
  rpc: vi.fn(async (name: string, args: Record<string, unknown>) => ({ error: null, name, args })),
  currentTarget: vi.fn(async (book: string) => ({ book, sheet_id: 987654321 })),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: "u", role: "accounting" }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/lib/grokbot/tabs", () => ({ currentTarget }));
vi.mock("@/actions/sheet-read", () => ({ readSheetNow: vi.fn() }));

import { configureWorkbook } from "@/actions/sheets";
import { WorkbookAssignment } from "@/components/sheets/assignment-form";
import { READ_WARNING, sheetProblem } from "@/lib/sheets/book-status";
import type { Workbook } from "@/lib/sheets/types";

const custodian = "11111111-1111-4111-8111-111111111111";
const fund = "22222222-2222-4222-8222-222222222222";
const book = {
  id: "buying", name: "MAD Buying", spreadsheet_id: "abc", custodian_id: custodian, fund_id: fund, enabled: true, active_sheet_id: 2, sync_error: null,
  catalog: [{ sheetId: 1, title: "OLD TAB" }, { sheetId: 2, title: "PCF REPLENISHMENT #16 - DECEMBER 2026" }],
} as unknown as Workbook;
const render = (patch: Partial<Workbook> = {}) =>
  renderToStaticMarkup(
    <WorkbookAssignment book={{ ...book, ...patch }} custodians={[{ id: custodian, full_name: "Custodian" }]} funds={[{ id: fund, name: "Buying" }]} assignments={[{ fund_id: fund, custodian_id: custodian }]} />,
  );
beforeEach(() => rpc.mockClear());

describe("Google Sheets assignments", () => {
  it("shows the current tab as a fact, with nothing to choose", () => {
    const html = render();
    expect(html).toContain("Current sheet tab");
    expect(html).toContain("PCF REPLENISHMENT #16 - DECEMBER 2026");
    expect(html).toContain("#gid=2");
    expect(html).not.toContain("OLD TAB");
    expect(html).not.toContain("Active worksheet");
  });

  it("saves the fund's current tab, so a page opened before a replenishment cannot send it back", async () => {
    expect(await configureWorkbook({ id: "buying", custodian, fund, enabled: true })).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("configure_sheet_workbook", { p_id: "buying", p_custodian: custodian, p_fund: fund, p_sheet: 987654321, p_enabled: true });
    currentTarget.mockRejectedValueOnce(new Error("offline"));
    expect(await configureWorkbook({ id: "buying", custodian, fund, enabled: true })).toMatchObject({ ok: false });
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("a read that was kept with a warning is not shown as a failed read", () => {
    expect(sheetProblem(null)).toBeNull();
    expect(sheetProblem(`${READ_WARNING}The OUT total stops early.`)).toEqual({ kind: "warning", text: "The OUT total stops early." });
    expect(sheetProblem("Refresh failed.")).toEqual({ kind: "failed", text: "Refresh failed." });
    expect(render({ sync_error: `${READ_WARNING}The OUT total stops early.` })).toContain("The sheet was read, but please check this");
    expect(render({ sync_error: "Refresh failed." })).toContain("The app could not read the sheet");
  });
});
