// What the app's last read of a workbook left behind. A read that was kept but found something odd in the sheet (a total
// that stops early, a formula error) is a warning; only a read that did not arrive is a failure.
export const READ_WARNING = "The sheet was read and saved, with a warning: ";

export function sheetProblem(syncError: string | null | undefined): { kind: "warning" | "failed"; text: string } | null {
  const text = (syncError ?? "").trim();
  if (!text) return null;
  return text.startsWith(READ_WARNING) ? { kind: "warning", text: text.slice(READ_WARNING.length) } : { kind: "failed", text };
}
