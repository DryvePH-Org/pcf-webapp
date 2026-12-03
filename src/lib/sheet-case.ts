// What is written into a Google Sheet is in CAPITALS (names, particulars, suppliers, plates, receipt numbers), whatever
// was typed in the app. The app keeps what was typed; only the copy sent to the sheet is changed. Extra spaces are
// dropped as well.
export function sheetCase(input: string): string {
  return input.replace(/\s+/g, " ").trim().toLocaleUpperCase("en-PH");
}
