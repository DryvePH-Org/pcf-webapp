import type { QuickRead } from "@/lib/quick-read";
import { isPositiveMoney, parseMoney } from "@/lib/money";
import { plateInText } from "@/lib/plate-in-text";
import type { LiquidationFormValues, LiquidationLine } from "@/lib/validators/liquidation";

// One cost in Quick Liquidation: the saved line plus what the screen needs while the photo is read and checked.
export type QuickLine = {
  id: string;
  particulars: string;
  amount: string;
  date: string;
  plate: string;
  receipt_path: string;
  extra_photos: string[];
  // a cost with no receipt: typed by the requester, so it counts as checked
  noReceipt: boolean;
  reason: string;
  // reading: waiting or being read; unread: could not be read (blur = this photo, down = reading is paused)
  reading: boolean;
  unread: "blur" | "down" | null;
  unsure: { amount: boolean; date: boolean; particulars: boolean };
  notReceipt: boolean;
  same: string;
  // the same receipt as an earlier one, until the requester says they are different
  twice: boolean;
  checked: boolean;
  // fields the requester typed; a read that arrives later never overwrites them
  typed: string[];
};

export type QuickField = "particulars" | "amount" | "date" | "plate" | "reason";

const noFlags = { amount: false, date: false, particulars: false };

export function lineFromSaved(item: LiquidationLine, read: QuickRead | null, readFailed: boolean): QuickLine {
  const details = (item.sheet_details ?? {}) as { plate?: string; expense_date?: string };
  const noReceipt = !item.receipt_path;
  return {
    id: item.id,
    particulars: item.particulars,
    amount: item.amount,
    date: details.expense_date ?? "",
    plate: details.plate ?? "",
    receipt_path: item.receipt_path,
    extra_photos: item.extra_photos ?? [],
    noReceipt,
    reason: noReceipt ? item.no_receipt_reason : "",
    reading: false,
    unread: !noReceipt && readFailed ? "blur" : null,
    unsure: noFlags,
    notReceipt: read?.notReceipt ?? false,
    same: read?.same ?? "",
    twice: false,
    // what is already saved was looked at before
    checked: Boolean(item.particulars.trim() && isPositiveMoney(item.amount)),
    typed: [],
  };
}

export function newPhotoLine(id: string, path: string, plate: string): QuickLine {
  return {
    id, particulars: "", amount: "", date: "", plate, receipt_path: path, extra_photos: [], noReceipt: false, reason: "",
    reading: true, unread: null, unsure: noFlags, notReceipt: false, same: "", twice: false, checked: false, typed: [],
  };
}

export function noReceiptLine(id: string, values: { amount: string; particulars: string; reason: string; date: string }, plate: string): QuickLine {
  return {
    id, ...values, plate, receipt_path: "", extra_photos: [], noReceipt: true,
    reading: false, unread: null, unsure: noFlags, notReceipt: false, same: "", twice: false, checked: true, typed: ["amount", "particulars", "reason", "date"],
  };
}

// A read fills only what is still empty; what the requester typed stays. The same receipt read twice is marked.
export function applyRead(lines: QuickLine[], id: string, read: QuickRead): QuickLine[] {
  return lines.map((line) => {
    if (line.id !== id) return line;
    // typed and saved while it waited to be read: nothing of theirs changes, only the fingerprint is kept
    if (!line.reading) return { ...line, same: read.same };
    const keep = (field: QuickField, value: string) => (line.typed.includes(field) || (line[field] ?? "").trim() ? line[field] : value);
    const filled: QuickLine = {
      ...line,
      reading: false,
      particulars: keep("particulars", read.particulars),
      amount: keep("amount", read.amount),
      date: keep("date", read.expense_date),
      plate: keep("plate", read.plate),
      unsure: {
        amount: read.unsure.amount && !line.typed.includes("amount"),
        date: read.unsure.date && !line.typed.includes("date"),
        particulars: read.unsure.particulars && !line.typed.includes("particulars"),
      },
      notReceipt: read.notReceipt,
      same: read.same,
      twice: Boolean(read.same) && lines.some((other) => other.id !== id && other.same === read.same),
    };
    // nothing useful came off the photo: the requester types it
    filled.unread = !filled.amount.trim() ? "blur" : null;
    return filled;
  });
}

export function flagCount(line: QuickLine) {
  return Number(line.unsure.amount) + Number(line.unsure.date) + Number(line.unsure.particulars) + Number(line.notReceipt);
}

// What still blocks a cost (shown in red); flags only ask for a look.
export function problems(line: QuickLine): QuickField[] {
  const out: QuickField[] = [];
  if (!line.particulars.trim() || plateInText(line.particulars)) out.push("particulars");
  if (!isPositiveMoney(line.amount)) out.push("amount");
  if (!line.date) out.push("date");
  if (line.noReceipt && !line.reason.trim()) out.push("reason");
  return out;
}

export const isComplete = (line: QuickLine) => problems(line).length === 0;

// The next cost to look at: ones that could not be read first, then flagged ones, then the rest in order.
export function nextToCheck(lines: QuickLine[], after?: string): QuickLine | undefined {
  const open = lines.filter((line) => !line.checked && !line.reading);
  if (after) {
    const start = lines.findIndex((line) => line.id === after) + 1;
    const ordered = [...lines.slice(start), ...lines.slice(0, start)].filter((line) => !line.checked && !line.reading);
    return ordered[0];
  }
  return open.find((line) => line.unread) ?? open.find((line) => flagCount(line) > 0 || line.twice) ?? open[0];
}

// Clear ones: read with no doubt, nothing missing, not a cost without a receipt.
export const clearOnes = (lines: QuickLine[]) =>
  lines.filter((line) => !line.checked && !line.reading && !line.unread && !line.noReceipt && !line.twice && flagCount(line) === 0 && isComplete(line));

export function spentCents(lines: QuickLine[]) {
  return lines.reduce((sum, line) => sum + (line.reading ? 0 : parseMoney(line.amount) ?? 0), 0);
}

// What is saved to the app: the complete costs only (one still being read or typed is kept on the device until done).
export function toForm(base: { id: string; filing_date: string }, department: string, unspent: string, lines: QuickLine[], onlyComplete: boolean): LiquidationFormValues {
  return {
    id: base.id,
    department,
    filing_date: base.filing_date,
    unspent_reason: lines.length ? "" : unspent,
    items: lines
      .filter((line) => !onlyComplete || isComplete(line))
      .map((line) => ({
        id: line.id,
        particulars: line.particulars.trim(),
        amount: line.amount.trim(),
        receipt_path: line.receipt_path,
        extra_photos: line.extra_photos,
        no_receipt_reason: line.noReceipt ? line.reason.trim() : "",
        sheet_details: { plate: line.plate.trim(), expense_date: line.date },
      })),
  };
}
