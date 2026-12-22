import { createHash } from "node:crypto";

// What Quick Liquidation shows the requester from a receipt read: only the fields they fill in. The supplier, TIN
// and receipt number stay in the stored read for the custodian. Warnings are reduced to the few that matter to the
// requester (most are about a missing TIN or store name, which are not theirs to fix).
export type QuickRead = {
  particulars: string;
  amount: string;
  expense_date: string;
  plate: string;
  unsure: { amount: boolean; date: boolean; particulars: boolean };
  // the photo looks like the petty cash voucher itself, not a receipt
  notReceipt: boolean;
  // a short fingerprint of store, date and total, to spot the same receipt sent twice
  same: string;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function quickRead(stored: unknown): QuickRead {
  const record = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const suggestion = record.suggestion && typeof record.suggestion === "object" ? (record.suggestion as Record<string, unknown>) : {};
  const warnings = Array.isArray(record.warnings) ? record.warnings.filter((w): w is string => typeof w === "string") : [];
  const says = (pattern: RegExp) => warnings.some((warning) => pattern.test(warning));
  const amount = text(suggestion.amount);
  const date = text(suggestion.expense_date);
  const supplier = text(suggestion.supplier);
  return {
    particulars: text(suggestion.particulars).slice(0, 120),
    amount,
    expense_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
    plate: text(suggestion.plate).slice(0, 40),
    unsure: {
      amount: says(/\b(total|amount)\b/i),
      date: says(/\bdate\b/i),
      particulars: !text(suggestion.particulars),
    },
    notReceipt: says(/\bvoucher\b.*\bnot a\b|\bnot a (sales )?receipt\b/i),
    same: supplier && amount && date ? createHash("sha256").update(`${supplier.toUpperCase()}|${date}|${amount}`).digest("hex").slice(0, 12) : "",
  };
}
