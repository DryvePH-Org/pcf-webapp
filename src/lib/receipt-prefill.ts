import { formatPHP, parseMoney } from "@/lib/money";
import type { CustodianReceipt } from "@/lib/validators/custodian-receipts";

// What the custodian's review opens with: the supplier, TIN and tag read from each photo in the background, with a
// supplier's TIN and tag as a custodian already confirmed them winning over a fresh reading (the reader gets TINs
// wrong too often to trust on its own). Only empty fields are filled; the amount and date are never touched, and
// anything that looks off is said next to the entry.

export type ReadResult = { suggestion: Record<string, string>; warnings: string[] };
export type ReadState = { status: "pending" | "reading" | "done" | "failed"; result: ReadResult | null };
export type SupplierMemory = { supplier_key: string; supplier: string; tin: string; tag: string };
export type ReadNote = {
  // where the filled fields came from
  from: ("photo" | "memory")[];
  // still in the queue, or could not be read
  state: "done" | "waiting" | "failed";
  warnings: string[];
};

export const supplierKey = (supplier: string) => supplier.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const digits = (value: string) => value.replace(/\D/g, "");

export function prefillFromReads(
  lines: CustodianReceipt[],
  reads: Map<string, ReadState>,
  memory: SupplierMemory[],
  tags: string[],
): { lines: CustodianReceipt[]; notes: Record<string, ReadNote> } {
  const remembered = new Map(memory.map((entry) => [entry.supplier_key, entry]));
  const notes: Record<string, ReadNote> = {};
  const filled = lines.map((line) => {
    const read = line.receipt_path ? reads.get(line.receipt_path) : undefined;
    if (!read) return line;
    if (read.status !== "done" || !read.result) {
      notes[line.id] = { from: [], state: read.status === "failed" ? "failed" : "waiting", warnings: [] };
      return line;
    }
    const s = read.result.suggestion;
    const from = new Set<"photo" | "memory">();
    const warnings = [...read.result.warnings];
    const next = { ...line };

    if (!next.supplier && s.supplier) {
      next.supplier = s.supplier;
      from.add("photo");
    }
    const known = next.supplier ? remembered.get(supplierKey(next.supplier)) : undefined;
    if (!next.tin) {
      if (known?.tin) {
        next.tin = known.tin;
        from.add("memory");
        if (s.tin && digits(s.tin) !== digits(known.tin)) {
          warnings.push(`The photo seems to show TIN ${s.tin}; the TIN confirmed before for this supplier (${known.tin}) is used. Check it.`);
        }
      } else if (s.tin) {
        next.tin = s.tin;
        from.add("photo");
      }
    }
    if (!next.tag) {
      if (known?.tag && (!tags.length || tags.includes(known.tag))) {
        next.tag = known.tag;
        from.add("memory");
      } else if (s.tag) {
        next.tag = s.tag;
        from.add("photo");
      }
    }
    const readAmount = s.amount ? parseMoney(s.amount) : null;
    const entered = parseMoney(line.amount);
    if (readAmount !== null && entered !== null && readAmount !== entered) {
      warnings.push(`The photo shows ${formatPHP(readAmount / 100)}; this entry says ${formatPHP(entered / 100)}.`);
    }
    // a filled field still needs the custodian's own check
    if (from.size) next.physical_checked = false;
    notes[line.id] = { from: [...from], state: "done", warnings: [...new Set(warnings)] };
    return next;
  });
  return { lines: filled, notes };
}
