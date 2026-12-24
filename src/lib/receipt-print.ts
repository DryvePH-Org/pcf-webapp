// The receipt paper of a printed liquidation: which pictures go on it, and how they share each sheet.
// The liquidation form always has its own paper; receipts never start under it.

export type PrintPaper = "a4" | "short" | "long";
export type ReceiptSize = "auto" | "large";

export const PRINT_MARGIN_MM = 12;
export const PRINT_PAPERS: Record<PrintPaper, { width: number; height: number; css: string }> = {
  a4: { width: 210, height: 297, css: "210mm 297mm" },
  short: { width: 215.9, height: 279.4, css: "8.5in 11in" },
  long: { width: 215.9, height: 330.2, css: "8.5in 13in" },
};
export const readPaper = (value: unknown): PrintPaper => (value === "short" || value === "long" ? value : "a4");

const PER_SHEET: Record<ReceiptSize, number> = { auto: 9, large: 4 };

export type PrintPicture = {
  path: string;
  // the line number on the form, or null for a picture only the custodian added
  line: string | null;
  particulars: string;
  amount: number;
  picture: number;
  pictures: number;
};

type Item = { id: string; position: number; particulars: string; amount: number | string; receipt_path: string | null };
type Entry = { particulars: string; amount: number | string; receipt_path: string | null };

// Every picture once, in the order of the form: each line's main picture, then its extra ones, then any picture
// that only the custodian's review holds.
export function printPictures(items: Item[], extraByItem: ReadonlyMap<string, string[]>, entries: Entry[]): PrintPicture[] {
  const byPath = new Map<string, PrintPicture>();
  for (const item of items) {
    const paths = [...new Set([item.receipt_path, ...(extraByItem.get(item.id) ?? [])])].filter((path): path is string => Boolean(path));
    paths.forEach((path, index) => {
      const same = byPath.get(path);
      if (same) {
        // one receipt that covers several lines prints once, under all their numbers
        same.line = `${same.line}, #${item.position}`;
        same.amount += Number(item.amount);
        same.particulars = `${same.particulars}; ${item.particulars}`;
      } else {
        byPath.set(path, { path, line: `#${item.position}`, particulars: item.particulars, amount: Number(item.amount), picture: index + 1, pictures: paths.length });
      }
    });
  }
  for (const entry of entries) {
    if (!entry.receipt_path || byPath.has(entry.receipt_path)) continue;
    byPath.set(entry.receipt_path, { path: entry.receipt_path, line: null, particulars: entry.particulars, amount: Number(entry.amount), picture: 1, pictures: 1 });
  }
  return [...byPath.values()];
}

// A browser can place these on a page. A PDF or an iPhone HEIC file has to be opened and printed by itself.
export const canPlaceOnPaper = (path: string) => /\.(jpe?g|png|webp|gif)$/i.test(path);
export const fileKind = (path: string) => path.split(".").pop()?.toUpperCase() ?? "";

export function receiptSheets<T>(pictures: T[], size: ReceiptSize): T[][] {
  const sheets: T[][] = [];
  for (let at = 0; at < pictures.length; at += PER_SHEET[size]) sheets.push(pictures.slice(at, at + PER_SHEET[size]));
  return sheets;
}

const CAPTION_MM = 9;
const GAP_MM = 4;

// The number of columns that prints these pictures largest. `ratios` are width / height of each picture.
export function receiptGrid(ratios: number[], paper: PrintPaper): { columns: number; rows: number } {
  const width = PRINT_PAPERS[paper].width - 2 * PRINT_MARGIN_MM;
  const height = PRINT_PAPERS[paper].height - 2 * PRINT_MARGIN_MM - CAPTION_MM;
  let best = { columns: 1, rows: Math.max(1, ratios.length), area: -1 };
  for (let columns = 1; columns <= Math.min(3, ratios.length); columns++) {
    const rows = Math.ceil(ratios.length / columns);
    const cellWidth = (width - GAP_MM * (columns - 1)) / columns;
    const cellHeight = (height - GAP_MM * (rows - 1)) / rows - CAPTION_MM;
    const area = ratios.reduce((sum, ratio) => {
      const printed = Math.min(cellHeight, cellWidth / ratio);
      return sum + printed * printed * ratio;
    }, 0);
    if (area > best.area) best = { columns, rows, area };
  }
  return { columns: best.columns, rows: best.rows };
}
