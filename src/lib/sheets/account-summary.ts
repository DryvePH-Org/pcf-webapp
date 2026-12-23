import type { SheetExpense, SheetMarker } from "./types";

// The summary of accounts of one sheet tab, for the current fund, for one replenishment, or for the whole tab.
// A replenishment pays back the expenses above its green marker, down from the marker before it. Everything comes from
// the app's copy of the sheet; the sheet itself is never changed.
export type AccountTotal = { tag: string; count: number; amount: number };
export type AccountSummary = {
  // "current", "all", or the replenishment number ("15")
  id: string;
  label: string;
  accounts: AccountTotal[];
  count: number;
  total: number;
  // the amount of the green marker; null for the current fund and the whole tab
  marker: number | null;
};
export const CURRENT = "current";
export const WHOLE_TAB = "all";
export const NO_TAG = "No tag";

type Line = Pick<SheetExpense, "source_row" | "category" | "amount">;
const cents = (value: number) => Math.round(Number(value) * 100);

function summarize(id: string, label: string, lines: Line[], marker: number | null): AccountSummary {
  const accounts = new Map<string, { tag: string; count: number; cents: number }>();
  let total = 0;
  for (const line of lines) {
    const tag = line.category.trim() || NO_TAG;
    // the sheet's SUMIF does not look at capitals either
    const account = accounts.get(tag.toUpperCase()) ?? { tag, count: 0, cents: 0 };
    account.count += 1;
    account.cents += cents(line.amount);
    total += cents(line.amount);
    accounts.set(tag.toUpperCase(), account);
  }
  return {
    id,
    label,
    marker,
    count: lines.length,
    total: total / 100,
    accounts: [...accounts.values()]
      .sort((a, b) => a.tag.localeCompare(b.tag))
      .map((account) => ({ tag: account.tag, count: account.count, amount: account.cents / 100 })),
  };
}

/** The current fund first, then the replenishments from the newest, then the whole tab. A marker with no expense above
 * it in this tab (the one a tab starts with) paid back expenses of an older tab, so it is not offered. */
export function accountSummaries(lines: Line[], markers: SheetMarker[]): AccountSummary[] {
  const sorted = [...markers].sort((a, b) => a.row - b.row);
  const replenished: AccountSummary[] = [];
  let above = 0;
  for (const marker of sorted) {
    const paidBack = lines.filter((line) => line.source_row > above && line.source_row < marker.row);
    above = marker.row;
    if (paidBack.length === 0) continue;
    // the same number typed twice stays two choices
    const id = replenished.some((entry) => entry.id === String(marker.number)) ? `${marker.number}-${marker.row}` : String(marker.number);
    replenished.push(summarize(id, `#${marker.number}`, paidBack, marker.amount));
  }
  return [
    summarize(CURRENT, "Current fund", lines.filter((line) => line.source_row > above), null),
    ...replenished.reverse(),
    summarize(WHOLE_TAB, "Whole tab", lines, null),
  ];
}

/** How far the expenses are from the marker, in pesos; 0 when they agree. */
export const markerDifference = (summary: AccountSummary) =>
  summary.marker === null ? 0 : (cents(summary.total) - cents(summary.marker)) / 100;
