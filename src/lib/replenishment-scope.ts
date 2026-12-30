import type { Messages } from "@/i18n";
import { replenishments } from "@/i18n/en/replenishments";
import { formatDate } from "@/lib/dates";
import { formatPHP } from "@/lib/money";

// What a replenishment report covers, in plain words, so nobody mistakes it for everything in the ledger: it holds
// only the vouchers bundled into it when it was prepared. Later expenses count toward the next replenishment, and the
// Google Sheet and the Accounting page, which count everything, can therefore show more.
export type ScopeInput = {
  voucherCount: number;
  entryCount: number;
  firstPcv: string | null;
  lastPcv: string | null;
  firstDate: string | null;
  lastDate: string | null;
  preparedOn: string;
  total: string;
  // expenses of the same fund approved after this was prepared and not part of any replenishment yet
  later: { count: number; amount: string } | null;
};
export type Scope = { covers: string; total: string; later: string | null; note: string };


// English unless other words are given: the printed copy is always in English.
export function describeScope(input: ScopeInput, w: Messages["replenishments"]["scope"] = replenishments.scope): Scope {
  const { firstPcv, lastPcv, firstDate, lastDate, later } = input;
  const range = firstPcv && lastPcv && firstPcv !== lastPcv ? w.range(firstPcv, lastPcv) : (firstPcv ?? "");
  const dates = firstDate ? w.dates(formatDate(firstDate), lastDate && lastDate !== firstDate ? formatDate(lastDate) : null) : "";
  return {
    covers: w.covers(input.entryCount, input.voucherCount, [range, dates].filter(Boolean).join(", "), formatDate(input.preparedOn)),
    total: w.total(formatPHP(input.total)),
    later: later && later.count > 0 ? w.later(later.count, formatPHP(later.amount)) : null,
    note: w.note,
  };
}
