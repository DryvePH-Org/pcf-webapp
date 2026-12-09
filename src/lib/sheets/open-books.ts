// Only the workbooks that have their own Grokbot are open (MAD Buying, DRYVE, MAD Operations, and the MAD PCF Docs, Admin & Bank and Selling sheets).
// The others stay closed and are opened one at a time. To open the next one, add
// its id here and in grokbot/targets.ts, and give it its own bot and routine.
export const OPEN_WORKBOOKS = ["buying", "dryve", "operations", "docs", "admin_bank", "selling"] as const;

export function isBookOpen(id: string) {
  return (OPEN_WORKBOOKS as readonly string[]).includes(id);
}

export const CLOSED_BOOK_MESSAGE =
  "This workbook is not open yet. Only MAD Buying, DRYVE, MAD Operations, MAD Docs, MAD Admin & Bank and MAD Selling are connected for now; the others will be opened one at a time.";
