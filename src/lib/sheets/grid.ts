import type { Cell, SheetMarker } from "./types";
const text = (cell?: Cell) =>
  String(cell?.userEnteredValue?.stringValue ?? cell?.formattedValue ?? "")
    .trim()
    .toUpperCase();
/** The cash-ledger subtotal can be unlabeled (Dryve) or use a singular label.
 * Prefer its self-bounded SUM in OUT over a later cash-on-hand summary label.
 * The MAD Docs and Admin & Bank sheets end the ledger with a plain "TOTAL" in the IN column beside a
 * per-cycle sum in OUT (N87 `=sum(N31:N40)`), which is not self-bounded.
 */
export function findLedgerBoundary(
  grid: Cell[][],
  header: number,
  out: number,
): number {
  let letter = "";
  for (let n = out + 1; n > 0; n = Math.floor((n - 1) / 26))
    letter = String.fromCharCode(65 + ((n - 1) % 26)) + letter;
  const subtotal = grid.findIndex((row, index) => {
    if (index <= header + 2) return false;
    const formula = row[out]?.userEnteredValue?.formulaValue?.replace(
      /\$/g,
      "",
    );
    const match = formula?.match(/^=?SUM\(([A-Z]+)(\d+):\1(\d+)\)$/i);
    return Boolean(
      match &&
        match[1].toUpperCase() === letter &&
        Number(match[3]) === index &&
        Number(match[2]) > header + 1,
    );
  });
  if (subtotal >= 0) return subtotal;
  const labelled = grid.findIndex(
    (row, index) =>
      index > header &&
      (row.some((cell) => /^TOTAL DISBURSEMENTS?$/.test(text(cell))) ||
        (out > 0 && text(row[out - 1]) === "TOTAL")),
  );
  if (labelled >= 0) return labelled;
  return grid.findIndex(
    (row, index) =>
      index > header &&
      row.some((cell) => /^(PREPARED|CHECKED|APPROVED) BY:?$/.test(text(cell))),
  );
}

/** Account-summary formulas also include tags with no historical expenses yet. The range is either plain
 * (`SUMIF($C$8:$C$340,"TAG",…`) or follows the choice in SUMMARY FOR (`SUMIF(INDEX($C:$C,$AB$2):INDEX($C:$C,$AB$3),"TAG",…`). */
export function sheetExpenseTags(grid: Cell[][]): string[] {
  const tags = new Set<string>();
  for (const row of grid) {
    for (const cell of row) {
      const formula = cell?.userEnteredValue?.formulaValue ?? "";
      for (const match of formula.matchAll(/SUMIF\((?:INDEX\([^()]*\):INDEX\([^()]*\)|[^,]+),\s*"([^"]+)"/gi))
        tags.add(match[1]);
    }
  }
  return [...tags].sort();
}

/** The number in a "REPLENISHMENT #NN" label. Buying writes "PCF REPLENISHMENT #01" in column F; DRYVE writes
 * "REPLENISHMENT #14" in column B, so every one of the leading label columns is checked. */
function markerNumber(row: Cell[]): number | null {
  let found: number | null = null;
  for (const cell of row.slice(0, 6)) {
    const label = String(cell?.userEnteredValue?.stringValue ?? cell?.formattedValue ?? "").trim();
    const match = label.match(/^(?:PCF )?REPLENISHMENT #(\d+)(?:\s|$)/i);
    if (match) found = Math.max(found ?? 0, Number(match[1]));
  }
  return found;
}
const amountIn = (row: Cell[], column: number) =>
  row[column]?.effectiveValue?.numberValue ?? row[column]?.userEnteredValue?.numberValue;

/** The green markers of the tab from top to bottom: number, sheet row (1-based) and the amount in the IN column.
 * A label only counts once its row holds an amount: staff sometimes type the next "REPLENISHMENT #13" row in advance. */
export function replenishmentMarkers(grid: Cell[][], amountColumn: number): SheetMarker[] {
  return grid.flatMap((row, index) => {
    const number = markerNumber(row), amount = amountIn(row, amountColumn);
    return number === null || typeof amount !== "number" ? [] : [{ number, row: index + 1, amount: Math.round(amount * 100) / 100 }];
  });
}

/** The greatest marker on the tab. When `amountColumn` (0-based, the IN column) is given, an unfunded placeholder does
 * not move the numbering. */
export function latestReplenishmentNumber(grid: Cell[][], amountColumn?: number): number {
  return grid.reduce(
    (latest, row) => (amountColumn !== undefined && typeof amountIn(row, amountColumn) !== "number" ? latest : Math.max(latest, markerNumber(row) ?? 0)),
    0,
  );
}
