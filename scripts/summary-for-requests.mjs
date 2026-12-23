// Prints the Google Sheets batchUpdate requests that make a fund's SUMMARY OF ACCOUNTS follow a choice
// (CURRENT FUND, #15, WHOLE TAB). Usage: node scripts/summary-for-requests.mjs buying
// It changes nothing itself. Read the live tab first: the lower summary moves down when lines are inserted.

// title = row of SUMMARY OF ACCOUNTS; box = its first column; totals = column, first and last row of both summaries.
// The lower range is wide on purpose: only cells with a summary formula are changed.
const FUNDS = {
  buying: { sheetId: 1042918180, first: 8, tag: "C", out: "N", amount: "M", title: 9, box: "Q", totals: [["T", 10, 46], ["E", 320, 420]] },
  dryve: { sheetId: 1251133408, first: 8, tag: "D", out: "K", amount: "J", title: 9, box: "N", totals: [["Q", 10, 39], ["E", 110, 200]] },
  operations: { sheetId: 180635821, first: 7, tag: "C", out: "N", amount: "M", title: 9, box: "Q", totals: [["T", 10, 47], ["E", 140, 240]] },
  docs: { sheetId: 178942171, first: 7, tag: "C", out: "N", amount: "M", title: 10, box: "Q", totals: [["T", 11, 22]] },
};
const fund = FUNDS[process.argv[2]];
if (!fund) throw new Error("Choose one of: " + Object.keys(FUNDS).join(", "));
const { sheetId, first, tag, out, amount, title, box, totals } = fund;

const index = (letter) => letter.charCodeAt(0) - 65;
const letter = (i) => String.fromCharCode(65 + i);
const b = index(box);
const choiceRow = title - 2;
const noteRow = title - 1;
const choice = "$" + letter(b + 1) + "$" + choiceRow;
const total = "$" + letter(b + 3) + "$" + noteRow;

const range = (c1, r1, c2, r2) => ({ sheetId, startColumnIndex: c1, endColumnIndex: c2 + 1, startRowIndex: r1 - 1, endRowIndex: r2 });
const value = (v) => (v.startsWith("=") ? { formulaValue: v } : { stringValue: v });
const cells = (c, r, rows) => ({
  updateCells: {
    start: { sheetId, columnIndex: c, rowIndex: r - 1 },
    rows: rows.map((row) => ({ values: row.map((v) => ({ userEnteredValue: value(v) })) })),
    fields: "userEnteredValue",
  },
});
const format = (where, userEnteredFormat, fields) => ({ repeatCell: { range: where, cell: { userEnteredFormat }, fields: "userEnteredFormat(" + fields + ")" } });
const color = (red, green, blue) => ({ rgbColor: { red, green, blue } });

// A marker is a row with REPLENISHMENT #N in column B or F and an amount in the IN column.
const labels = `$B$${first}:$B&"|"&$F$${first}:$F`;
const number = `IFERROR(REGEXEXTRACT(${labels},"(?i)(?:^|\\|)\\s*(?:PCF )?REPLENISHMENT\\s*#\\s*0*([0-9]+)"),"")`;
const cash = `$${amount}$${first}:$${amount}`;
const markers = `=IFERROR(SORT(FILTER({ARRAYFORMULA("#"&${number}),ARRAYFORMULA(ROW(${cash})),${cash}},ARRAYFORMULA(${number}<>""),ARRAYFORMULA(ISNUMBER(${cash}))),2,FALSE),"")`;
const marker = (i) => `VLOOKUP(${choice},$AA$7:$AC$60,${i},FALSE)`;
const firstRow = `=IF(${choice}="WHOLE TAB",${first},MAX(${first},MAXIFS($AB$7:$AB$60,$AB$7:$AB$60,"<="&$AB$3)+1))`;
const lastRow = `=IFERROR(${marker(2)}-1,ROWS($${tag}:$${tag}))`;
const note =
  `=IF(ISERROR($AA$7),"CHECK HIDDEN COLUMNS AA TO AC",IF(${choice}="WHOLE TAB","All expenses in this tab",` +
  `IFERROR(IF(ROUND(${total}-${marker(3)},2)=0,"Paid back by "&${choice}&", same as its marker","Marker "&${choice}&" is "&TEXT(${marker(3)},"#,##0.00")&", not the same"),` +
  `IF($AA$7="","No replenishment yet","Not replenished yet, after "&$AA$7))))`;

const [upper] = totals;
const requests = [
  cells(26, 1, [["Used by SUMMARY FOR. Do not edit."], ["First row", firstRow], ["Last row", lastRow]]),
  cells(26, 5, [["CURRENT FUND"], ["WHOLE TAB"], [markers]]),
  cells(b, choiceRow, [["SUMMARY FOR:", "CURRENT FUND"]]),
  cells(b, noteRow, [[note]]),
  cells(b + 3, noteRow, [[`=SUM(${upper[0]}${upper[1]}:${upper[0]}${upper[2]})`]]),
  { mergeCells: { range: range(b + 1, choiceRow, b + 3, choiceRow), mergeType: "MERGE_ALL" } },
  { mergeCells: { range: range(b, noteRow, b + 2, noteRow), mergeType: "MERGE_ALL" } },
  format(range(b, choiceRow, b, choiceRow), { backgroundColorStyle: color(0.7058824, 0.654902, 0.8392157), textFormat: { bold: true } }, "backgroundColorStyle,textFormat.bold"),
  format(range(b + 1, choiceRow, b + 3, choiceRow), { backgroundColorStyle: color(1, 0.95, 0.8), textFormat: { bold: true }, horizontalAlignment: "CENTER" }, "backgroundColorStyle,textFormat.bold,horizontalAlignment"),
  format(range(b, noteRow, b + 2, noteRow), { textFormat: { italic: true }, wrapStrategy: "CLIP" }, "textFormat.italic,wrapStrategy"),
  format(range(b + 3, noteRow, b + 3, noteRow), { textFormat: { bold: true }, numberFormat: { type: "NUMBER", pattern: "#,##0.00" } }, "textFormat.bold,numberFormat"),
  {
    setDataValidation: {
      range: range(b + 1, choiceRow, b + 3, choiceRow),
      rule: { condition: { type: "ONE_OF_RANGE", values: [{ userEnteredValue: "=$AA$5:$AA$60" }] }, strict: true, showCustomUi: true },
    },
  },
  // Changed in place, so every tag stays as it is. The replacement is a regular-expression one, so its $ is escaped.
  ...totals.flatMap(([c, r1, r2]) =>
    [tag, out].map((column) => ({
      findReplace: {
        range: range(index(c), r1, index(c), r2),
        find: `\\$${column}\\$[0-9]+:\\$${column}\\$[0-9]+`,
        replacement: `INDEX(\\$${column}:\\$${column},\\$AB\\$2):INDEX(\\$${column}:\\$${column},\\$AB\\$3)`,
        searchByRegex: true,
        includeFormulas: true,
        matchCase: true,
      },
    })),
  ),
  { updateDimensionProperties: { range: { sheetId, dimension: "COLUMNS", startIndex: 26, endIndex: 29 }, properties: { hiddenByUser: true }, fields: "hiddenByUser" } },
];
console.log(JSON.stringify(requests));
