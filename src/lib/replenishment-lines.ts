// What each voucher in a replenishment paid for, ready to show on the page, the printed copy and the CSV.

export type VoucherLine = {
  particulars: string;
  amount: string;
  category_name: string;
  // the car, only when the particulars do not already name it
  plate: string | null;
};

type LinesOf = { lines: VoucherLine[] };

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export function plateToShow(plate: string | null | undefined, particulars: string): string | null {
  const value = plate?.trim() ?? "";
  const key = plain(value);
  if (!key || key === "na" || key === "none") return null;
  return plain(particulars).includes(key) ? null : value;
}

// What the cash was asked for. Null when the expenses already say the same thing, so nothing is printed twice.
export function purposeToShow(purpose: string, lines: { particulars: string }[]): string | null {
  const text = purpose.trim();
  const key = plain(text);
  if (!key) return null;
  if (lines.some((line) => plain(line.particulars).includes(key))) return null;
  return plain(lines.map((line) => line.particulars).join("")) === key ? null : text;
}

export const lineText = (line: VoucherLine) => [line.particulars.trim() || "—", line.plate].filter(Boolean).join(" · ");

export function sumMoney(values: string[]): string {
  return (values.reduce((sum, value) => sum + Math.round(Number(value) * 100), 0) / 100).toFixed(2);
}

export function categoryTotals(vouchers: LinesOf[]) {
  const totals = new Map<string, { count: number; centavos: number }>();
  for (const line of vouchers.flatMap((voucher) => voucher.lines)) {
    const current = totals.get(line.category_name) ?? { count: 0, centavos: 0 };
    current.count += 1;
    current.centavos += Math.round(Number(line.amount) * 100);
    totals.set(line.category_name, current);
  }
  return [...totals.entries()]
    .sort(([, a], [, b]) => b.centavos - a.centavos)
    .map(([name, total]) => ({ name, count: total.count, amount: (total.centavos / 100).toFixed(2) }));
}
