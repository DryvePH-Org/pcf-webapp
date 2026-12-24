import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReceiptPrintSheets } from "@/components/liquidations/receipt-print-sheets";
import { canPlaceOnPaper, printPictures, readPaper, receiptGrid, receiptSheets } from "@/lib/receipt-print";

const item = (position: number, receipt_path: string | null, amount = 100) => ({ id: `i${position}`, position, particulars: `Expense ${position}`, amount, receipt_path });

describe("which pictures are printed", () => {
  it("takes every picture in the order of the form, with the extra ones after the main one", () => {
    const found = printPictures([item(1, "a.jpg"), item(2, null), item(3, "c.jpg")], new Map([["i1", ["a2.jpg"]]]), []);
    expect(found.map((p) => [p.line, p.path, p.picture, p.pictures])).toEqual([["#1", "a.jpg", 1, 2], ["#1", "a2.jpg", 2, 2], ["#3", "c.jpg", 1, 1]]);
  });
  it("prints a receipt shared by two lines once, with both numbers and the whole amount", () => {
    const found = printPictures([item(1, "a.jpg", 100), item(2, "a.jpg", 50.5)], new Map(), []);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ line: "#1, #2", amount: 150.5 });
  });
  it("adds a picture only the custodian attached, and never repeats one", () => {
    const entry = (receipt_path: string) => ({ particulars: "Toll", amount: "20.00", receipt_path });
    const found = printPictures([item(1, "a.jpg")], new Map(), [entry("a.jpg"), entry("new.jpg")]);
    expect(found.map((p) => [p.line, p.path])).toEqual([["#1", "a.jpg"], [null, "new.jpg"]]);
  });
  it("knows what a browser cannot place on a page", () => {
    expect(["x/a.jpg", "x/a.PNG", "x/a.webp"].every(canPlaceOnPaper)).toBe(true);
    expect(["x/a.pdf", "x/a.heic", "x/a.heif"].some(canPlaceOnPaper)).toBe(false);
  });
});

describe("how receipts share the paper", () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => i);
  it("puts nine on a sheet, or four when large, and loses none", () => {
    expect(receiptSheets(list(9), "auto").map((s) => s.length)).toEqual([9]);
    expect(receiptSheets(list(10), "auto").map((s) => s.length)).toEqual([9, 1]);
    expect(receiptSheets(list(9), "large").map((s) => s.length)).toEqual([4, 4, 1]);
    expect(receiptSheets([], "auto")).toEqual([]);
  });
  it("picks the columns that print the pictures largest", () => {
    const tall = (n: number) => list(n).map(() => 0.5);
    expect(receiptGrid(tall(1), "a4")).toEqual({ columns: 1, rows: 1 });
    expect(receiptGrid(tall(9), "a4")).toEqual({ columns: 3, rows: 3 });
    expect(receiptGrid(list(2).map(() => 2), "a4")).toEqual({ columns: 1, rows: 2 });
  });
  it("falls back to A4 for an unknown saved paper", () => {
    expect([readPaper("long"), readPaper("short"), readPaper("x"), readPaper(null)]).toEqual(["long", "short", "a4", "a4"]);
  });
});

describe("the receipt paper", () => {
  const pictures = Array.from({ length: 10 }, (_, i) => ({ path: `${i}.jpg`, line: `#${i + 1}`, particulars: `Expense ${i + 1}`, amount: 100 + i, picture: 1, pictures: 1, url: `https://example.test/${i}.jpg`, ratio: 0.6 }));
  const separate = [{ path: "x.pdf", line: "#11", particulars: "Hotel", amount: 5, picture: 1, pictures: 1 }];
  const render = (afterForm: boolean) => renderToStaticMarkup(<ReceiptPrintSheets pcv="B-0000" name="Sample Employee" pictures={pictures} separate={separate} paper="a4" size="auto" afterForm={afterForm} />);

  it("starts on a new sheet after the form, and names the voucher, the line and the amount", () => {
    const html = render(true);
    expect(html.match(/data-receipt-sheet/g)).toHaveLength(2);
    expect(html.match(/break-before:page/g)).toHaveLength(2);
    for (const text of ["B-0000", "Receipt sheet 2 of 2", "#10", "109.00", "Printed separately: #11 (PDF)"]) expect(html).toContain(text);
  });
  it("does not begin with an empty sheet when the form is left out", () => {
    expect(render(false).match(/break-before:page/g)).toHaveLength(1);
  });
});
