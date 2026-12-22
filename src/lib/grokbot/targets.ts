// The sheets Grokbot may write to, and which bot serves each one. One bot per
// spreadsheet: every bot has its own webhook URL and secret (server settings).
// The spreadsheet is fixed here; the tab inside it is not. Since phase 88 every
// replenishment opens its own tab, and the database keeps the list (grokbot_tabs)
// and refuses any other. Read the tab with currentTarget() in tabs.ts.
// Adding a sheet means adding it here AND in grokbot_tabs, on purpose.
export type GrokbotBook = "buying" | "dryve" | "operations" | "docs" | "admin_bank" | "selling";

export type GrokbotTarget = {
  book: GrokbotBook;
  spreadsheet_id: string;
  // In GROKBOT_TARGETS: the tab in use when phase 88 was made (its first row in grokbot_tabs), not the tab in use now.
  sheet_id: number;
  sheet_title: string;
  // Names of the server settings that hold this bot's webhook URL and secret.
  env: { url: string; secret: string };
  // The routine document this bot's saved instructions come from.
  routine: string;
  // Column layout of the ledger: what an expense line must carry.
  layout: {
    // The sheet has a COMPANY column filled per line (the custodian picks it in receipt review).
    companies: readonly string[];
    // Checks a completed financial report must pass, besides the shared ones.
    extraChecks: readonly string[];
    // Checks that do not exist on this sheet.
    skippedChecks: readonly string[];
    // The IN column (0-based) that a replenishment marker row carries its amount in.
    markerAmountColumn: number;
    // The fewest rows a refresh snapshot of that first tab may have (it must cover every used ledger, summary and sign-off
    // row). A tab opened by a replenishment uses NEW_TAB_MIN_ROWS.
    minSnapshotRows: number;
  };
};

// Everything about a sheet except its tab, so nothing writes to a fixed tab by mistake.
export type GrokbotSheet = Omit<GrokbotTarget, "sheet_id" | "sheet_title">;

// The routines leave a new tab at least 40 ledger rows, under a header that ends on row 4 or 5.
export const NEW_TAB_MIN_ROWS = 45;

export const GROKBOT_TARGETS = {
  buying: {
    book: "buying",
    spreadsheet_id: "1LJCbzcYSUQ0qiB5s_XA4-QkuecXSB-1P45nISZxsrEk",
    sheet_id: 1042918180,
    sheet_title: "PCF REPLENISHMENT - BUYING (NOV-DEC 2026)",
    env: { url: "GROKBOT_WEBHOOK_URL", secret: "GROKBOT_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_BUYING_ROUTINE.md",
    layout: { companies: [], extraChecks: ["input_vat_preserved"], skippedChecks: [], markerAmountColumn: 12, minSnapshotRows: 89 },
  },
  dryve: {
    book: "dryve",
    spreadsheet_id: "1N705j5lSHGXgjqgdj8vPSe3HbgNA1QXRd9RWzTPcCBQ",
    sheet_id: 1251133408,
    sheet_title: "DRYVE PCF - NOV TO DEC 2026",
    env: { url: "GROKBOT_DRYVE_WEBHOOK_URL", secret: "GROKBOT_DRYVE_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_DRYVE_ROUTINE.md",
    layout: { companies: ["DRYVE", "VENTA"], extraChecks: ["expense_types_valid"], skippedChecks: ["input_vat_preserved"], markerAmountColumn: 9, minSnapshotRows: 89 },
  },
  // Operations Parts & Repairs PCF. The spreadsheet and tab IDs are the real ones once the sheet link is known.
  operations: {
    book: "operations",
    spreadsheet_id: "1uG_1IEvMSnKl2WcQFbRA0mCWs6vudCCPlVVDifkjiak",
    sheet_id: 180635821,
    sheet_title: "PCF REPLENISHMENT #1 (NEW)",
    env: { url: "GROKBOT_OPERATIONS_WEBHOOK_URL", secret: "GROKBOT_OPERATIONS_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_OPERATIONS_ROUTINE.md",
    layout: { companies: [], extraChecks: ["input_vat_preserved"], skippedChecks: [], markerAmountColumn: 12, minSnapshotRows: 60 },
  },
  // MAD PCF - DOCS (Hannah Libres). One continuous tab; same B:O columns as Operations.
  docs: {
    book: "docs",
    spreadsheet_id: "187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs",
    sheet_id: 178942171,
    sheet_title: "PCF REPLENISHMENT #1",
    env: { url: "GROKBOT_DOCS_WEBHOOK_URL", secret: "GROKBOT_DOCS_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_DOCS_ROUTINE.md",
    layout: { companies: [], extraChecks: ["input_vat_preserved"], skippedChecks: [], markerAmountColumn: 12, minSnapshotRows: 95 },
  },
  // MAD PCF - ADMIN & BANK (Elli Garcia). A copy of the DOCS template, so its tab has the same numeric ID in another spreadsheet.
  admin_bank: {
    book: "admin_bank",
    spreadsheet_id: "1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo",
    sheet_id: 178942171,
    sheet_title: "PCF REPLENISHMENT #1",
    env: { url: "GROKBOT_ADMIN_BANK_WEBHOOK_URL", secret: "GROKBOT_ADMIN_BANK_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_ADMIN_BANK_ROUTINE.md",
    layout: { companies: [], extraChecks: ["input_vat_preserved"], skippedChecks: [], markerAmountColumn: 12, minSnapshotRows: 96 },
  },
  // MAD PCF - SELLING (Sweet Yapit). Columns A:M with no voucher column: the voucher number leads PARTICULARS as "[SEL-0001] ...".
  selling: {
    book: "selling",
    spreadsheet_id: "1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4",
    sheet_id: 1264318836,
    sheet_title: "REPLENISHMENT#15 - DECEMBER 2026",
    env: { url: "GROKBOT_SELLING_WEBHOOK_URL", secret: "GROKBOT_SELLING_WEBHOOK_SECRET" },
    routine: "docs/GROKBOT_SELLING_ROUTINE.md",
    layout: { companies: [], extraChecks: ["input_vat_preserved"], skippedChecks: [], markerAmountColumn: 10, minSnapshotRows: 101 },
  },
} as const satisfies Record<GrokbotBook, GrokbotTarget>;

export const GROKBOT_BOOKS = Object.keys(GROKBOT_TARGETS) as GrokbotBook[];

export function isGrokbotBook(value: unknown): value is GrokbotBook {
  return typeof value === "string" && (GROKBOT_BOOKS as string[]).includes(value);
}

export function targetForBook(book: string): GrokbotSheet {
  if (!isGrokbotBook(book)) throw new Error("Grokbot is not configured for this workbook.");
  return GROKBOT_TARGETS[book];
}

export function targetForSpreadsheet(spreadsheetId: string): GrokbotSheet | null {
  return GROKBOT_BOOKS.map((book) => GROKBOT_TARGETS[book] as GrokbotTarget).find((target) => target.spreadsheet_id === spreadsheetId) ?? null;
}

export function minSnapshotRows(target: GrokbotTarget) {
  return target.sheet_id === GROKBOT_TARGETS[target.book].sheet_id ? target.layout.minSnapshotRows : NEW_TAB_MIN_ROWS;
}

// The part of a target that travels in a webhook envelope and a snapshot.
export function targetEnvelope(target: GrokbotTarget) {
  return { spreadsheet_id: target.spreadsheet_id, sheet_id: target.sheet_id, sheet_title: target.sheet_title };
}
