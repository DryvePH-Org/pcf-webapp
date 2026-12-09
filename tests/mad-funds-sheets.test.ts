import { describe, expect, it } from "vitest";

import { findLedgerBoundary, latestReplenishmentNumber } from "@/lib/sheets/grid";
import { summarizeLedger } from "@/lib/sheets/ledger-summary";
import { parseExpenseRows } from "@/lib/sheets/parser";
import { grokbotFinancialEvent } from "@/lib/grokbot/contract";
import { snapshotSchemaFor } from "@/lib/grokbot/results";
import { GROKBOT_TARGETS, targetEnvelope, targetForSpreadsheet } from "@/lib/grokbot/targets";
import type { Cell } from "@/lib/sheets/types";

// Synthetic copies of the MAD PCF Docs / Admin & Bank and Selling layouts. Made-up names and amounts.
const text = (value: string): Cell => ({ userEnteredValue: { stringValue: value }, effectiveValue: { stringValue: value }, formattedValue: value });
const num = (value: number, formula?: string): Cell => ({
  userEnteredValue: formula ? { formulaValue: formula } : { numberValue: value },
  effectiveValue: { numberValue: value },
  formattedValue: String(value),
});
const serial = (iso: string) => (Date.parse(iso) - Date.UTC(1899, 11, 30)) / 86400000;
const blank = (rows: number, cols: number): Cell[][] => Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({}) as Cell));
const setter = (grid: Cell[][]) => (ref: string, cell: Cell) => {
  grid[Number(ref.slice(1)) - 1][ref.charCodeAt(0) - 65] = cell;
};

// Docs: B:O like Operations, markers typed in column B, a plain "TOTAL" in M87 beside a per-cycle sum in N87.
function docsGrid(): Cell[][] {
  const grid = blank(95, 20);
  const set = setter(grid);
  ["#", "TAG", "PCF#", "DATE", "PARTICULAR", "PLATE", "POINT PERSON", "COMPANY / PAYEE", "SI/OR#", "TIN NUMBER", "INPUT VAT", "IN", "OUT", "BALANCE"]
    .forEach((header, index) => set(`${String.fromCharCode(66 + index)}5`, text(header)));
  set("B6", text("BEGINNING BALANCE")); set("M6", num(70000)); set("O6", num(70000, "=L6+M6-N6"));
  set("Q5", text("TOTAL IN:")); set("R5", text("TOTAL OUT:")); set("S5", text("BALANCE:"));
  set("B7", num(1)); set("C7", text("CE - TRANSFER")); set("D7", num(5651)); set("E7", num(serial("2026-11-16")));
  set("F7", text("TRANSFER OF A CAR")); set("G7", text("ABC123")); set("H7", text("DOCS PERSON")); set("I7", text("AGENT")); set("N7", num(4500));
  set("O7", num(65500, "=O6+L7+M7-N7"));
  set("B8", text("PCF REPLENISHMENT #3")); set("E8", num(serial("2026-11-27"))); set("M8", num(4500)); set("O8", num(70000, "=O7+L8:L86+M8:M86-N7:N86"));
  set("B9", num(5)); set("C9", text("NCE - MEALS")); set("D9", text("DOC-0001")); set("E9", num(serial("2026-12-10")));
  set("F9", text("LUNCH")); set("H9", text("DOCS PERSON")); set("N9", num(300)); set("O9", num(69700, "=O8+L9+M9-N9"));
  for (let row = 10; row <= 86; row++) set(`O${row}`, num(69700, `=O${row - 1}+L${row}:L86+M${row}:M86-N${row - 1}:N86`));
  set("M87", text("TOTAL")); set("N87", num(300, "=sum(N9:N9)"));
  set("D89", text("PREPARED BY:")); set("D92", text("CHECKED BY:")); set("D95", text("APPROVED BY:"));
  return grid;
}

// Selling: A:M, no # and no voucher column; the bot writes "[SEL-0001] ..." in PARTICULARS and the marker label in D.
function sellingGrid(): Cell[][] {
  const grid = blank(101, 19);
  const set = setter(grid);
  ["DATE", "EXPENSE TYPE", "POINT PERSON", "PARTICULARS", "PLATE#", "PAYEE/COMPANY", "TIN", "ADDRESS", "SI#", "INPUT VAT", "IN", "OUT", "BALANCE"]
    .forEach((header, index) => set(`${String.fromCharCode(65 + index)}4`, text(header)));
  set("A2", text("ADVANCES")); set("B2", num(30000));
  set("A5", text("BALANCE FORWARDED")); set("M5", num(3000, "='REPLENISHMENT#14 - NOVEMBER 2026'!M45"));
  set("I6", text("REPLENISHMENT #8")); set("K6", num(47000, "='REPLENISHMENT#14 - NOVEMBER 2026'!L51")); set("M6", num(50000, "=M5+K6-L6"));
  set("A7", num(serial("2026-12-01"))); set("C7", text("SALES PERSON")); set("D7", text("LOAD ALLOWANCE")); set("L7", num(300)); set("M7", num(49700, "=M6+K7-L7"));
  set("A8", num(serial("2026-12-10"))); set("B8", text("NCE - MEALS")); set("C8", text("SALES PERSON")); set("D8", text("[SEL-0001] TEAM LUNCH"));
  set("F8", text("JOLLIBEE")); set("I8", text("12345")); set("L8", num(700)); set("M8", num(49000, "=M7+K8-L8"));
  set("A9", num(serial("2026-12-11"))); set("C9", text("CUSTODIAN")); set("D9", text("REPLENISHMENT #16")); set("K9", num(1000)); set("M9", num(50000, "=M8+K9-L9"));
  for (let row = 10; row <= 48; row++) set(`M${row}`, num(50000, `=M${row - 1}+K${row}-L${row}`));
  set("H49", text("TOTAL FOR REPLENISHMENT")); set("K49", text("TOTAL DISBURSEMENT")); set("L49", num(1000, "=SUM(L7:L47)"));
  set("B52", text("PREPARED BY:")); set("E55", text("CASH ON HAND"));
  set("B64", text("SUMMARY OF ACCOUNTS")); set("B65", text("NCE - MEALS")); set("C65", num(700, '=SUMIF($B$7:$B$43,"NCE - MEALS",$L$7:$L$43)'));
  return grid;
}

describe("the MAD Docs and Admin & Bank layout", () => {
  it("ends the ledger at the TOTAL row, not at the sign-offs", () => {
    const grid = docsGrid();
    expect(findLedgerBoundary(grid, 4, 13)).toBe(86);
    const summary = summarizeLedger(grid)!;
    expect(summary.outflows).toBe(4800); // the per-cycle TOTAL in N87 is not counted as an expense
    expect(summary.inflows).toBe(74500);
    expect(summary.ledger_balance).toBe(69700);
  });

  it("counts the staff markers typed in column B with an amount in M", () => {
    expect(latestReplenishmentNumber(docsGrid(), GROKBOT_TARGETS.docs.layout.markerAmountColumn)).toBe(3);
  });

  it("reads the voucher from the PCF# column", () => {
    const rows = parseExpenseRows("docs", GROKBOT_TARGETS.docs.sheet_id, GROKBOT_TARGETS.docs.sheet_title, docsGrid());
    expect(rows.map((row) => row.voucher)).toEqual(["5651", "DOC-0001"]);
  });
});

describe("the MAD Selling layout", () => {
  it("reads the voucher number from the start of PARTICULARS", () => {
    const rows = parseExpenseRows("selling", GROKBOT_TARGETS.selling.sheet_id, GROKBOT_TARGETS.selling.sheet_title, sellingGrid());
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ source_row: 7, voucher: "", category: "", person: "SALES PERSON" });
    expect(rows[1]).toMatchObject({ source_row: 8, voucher: "SEL-0001", category: "NCE - MEALS", supplier: "JOLLIBEE", receipt_number: "12345" });
  });

  it("ends the ledger at TOTAL DISBURSEMENT", () => {
    const summary = summarizeLedger(sellingGrid())!;
    expect(summary.outflows).toBe(1000);
    expect(summary.ledger_balance).toBe(50000);
  });

  it("counts a funded marker in column D, and ignores the stale funding label in column I", () => {
    expect(latestReplenishmentNumber(sellingGrid(), GROKBOT_TARGETS.selling.layout.markerAmountColumn)).toBe(16);
    const before = sellingGrid();
    before[8][3] = {};
    expect(latestReplenishmentNumber(before, GROKBOT_TARGETS.selling.layout.markerAmountColumn)).toBe(0);
  });
});

describe("three more Grokbot sheets", () => {
  it("are their own targets with their own bot settings", () => {
    const books = ["docs", "admin_bank", "selling"] as const;
    for (const book of books) {
      const { spreadsheet_id, sheet_id } = GROKBOT_TARGETS[book];
      expect(targetForSpreadsheet(spreadsheet_id, sheet_id)?.book).toBe(book);
    }
    const envs = Object.values(GROKBOT_TARGETS).map((target) => target.env.url);
    expect(new Set(envs).size).toBe(envs.length);
  });

  it("keeps the two copies of one template apart by spreadsheet", () => {
    expect(GROKBOT_TARGETS.docs.sheet_id).toBe(GROKBOT_TARGETS.admin_bank.sheet_id);
    expect(targetForSpreadsheet(GROKBOT_TARGETS.admin_bank.spreadsheet_id, GROKBOT_TARGETS.docs.sheet_id)?.book).toBe("admin_bank");
  });

  it("accepts a job for each new sheet", () => {
    for (const book of ["docs", "admin_bank", "selling"] as const) {
      const operation = "00000000-0000-4000-8000-000000000001";
      const event = grokbotFinancialEvent.safeParse({
        protocol_version: "pcf.grokbot.v1",
        operation_id: operation,
        event: "pcf.liquidation.approved",
        target: targetEnvelope(GROKBOT_TARGETS[book]),
        liquidation_id: "00000000-0000-4000-8000-000000000002",
        voucher_id: "00000000-0000-4000-8000-000000000003",
        voucher_number: "DOC-0001",
        requester_name: "Requester",
        department: "",
        filing_date: "2026-12-10",
        custodian_approved_at: "2026-12-10T01:00:00Z",
        custodian_id: "00000000-0000-4000-8000-000000000004",
        amount_received: "300.00",
        total_spent: "300.00",
        return_amount: "0.00",
        reimbursement_amount: "0.00",
        lines: [{
          entry_id: "00000000-0000-4000-8000-000000000005", particulars: "LUNCH", amount: "300.00", tag: "NCE - MEALS",
          expense_date: "2026-12-10", supplier: "", tin: "", receipt_number: "", plate: "",
        }],
      });
      expect(event.success, book).toBe(true);
    }
  });

  it("accepts a snapshot of each sheet's own tab only", () => {
    const docs = snapshotSchemaFor(GROKBOT_TARGETS.docs);
    expect(docs.safeParse({ ...targetEnvelope(GROKBOT_TARGETS.docs), grid: docsGrid() }).success).toBe(true);
    expect(docs.safeParse({ ...targetEnvelope(GROKBOT_TARGETS.admin_bank), grid: docsGrid() }).success).toBe(false);
    const selling = snapshotSchemaFor(GROKBOT_TARGETS.selling);
    expect(selling.safeParse({ ...targetEnvelope(GROKBOT_TARGETS.selling), grid: sellingGrid() }).success).toBe(true);
  });
});
