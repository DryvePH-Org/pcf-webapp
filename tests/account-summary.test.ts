import { expect, it } from "vitest";

import { accountSummaries, markerDifference } from "@/lib/sheets/account-summary";
import { replenishmentMarkers } from "@/lib/sheets/grid";
import type { Cell } from "@/lib/sheets/types";

const line = (source_row: number, category: string, amount: number) => ({ source_row, category, amount });
// #12 opens the tab (row 7), #13 is on row 10, #14 on row 13; rows 14 and 15 are not replenished yet
const lines = [
  line(8, "CE - FUEL", 100.1), line(9, "ce - fuel", 200.2),
  line(11, "NCE - MEALS", 50), line(12, "", 25),
  line(14, "CE - FUEL", 10), line(15, "NCE - MEALS", 5),
];
const markers = [{ number: 12, row: 7, amount: 3300 }, { number: 13, row: 10, amount: 300.3 }, { number: 14, row: 13, amount: 80 }];
const pick = (id: string) => accountSummaries(lines, markers).find((entry) => entry.id === id)!;

it("offers the current fund, the replenishments of this tab from the newest, and the whole tab", () => {
  expect(accountSummaries(lines, markers).map((entry) => entry.label)).toEqual(["Current fund", "#14", "#13", "Whole tab"]);
});

it("adds up only the expenses each replenishment paid back", () => {
  expect(pick("current")).toMatchObject({ total: 15, count: 2, marker: null });
  expect(pick("14").accounts).toEqual([{ tag: "NCE - MEALS", count: 1, amount: 50 }, { tag: "No tag", count: 1, amount: 25 }]);
  // capitals do not split an account, and centavos add up exactly
  expect(pick("13").accounts).toEqual([{ tag: "CE - FUEL", count: 2, amount: 300.3 }]);
  expect(pick("all").total).toBe(390.3);
});

it("every expense belongs to exactly one part of the tab", () => {
  const parts = accountSummaries(lines, markers).filter((entry) => entry.id !== "all");
  expect(parts.reduce((sum, entry) => sum + entry.count, 0)).toBe(lines.length);
});

it("says how far a replenishment is from its marker", () => {
  expect(markerDifference(pick("13"))).toBe(0);
  expect(markerDifference(pick("14"))).toBe(-5);
  expect(markerDifference(pick("current"))).toBe(0);
});

it("a fund with no marker yet has its whole tab as the current fund", () => {
  const [current, whole] = accountSummaries(lines, []);
  expect(current.total).toBe(whole.total);
});

it("keeps both when a number was typed twice", () => {
  const twice = accountSummaries(lines, [{ number: 13, row: 10, amount: 1 }, { number: 13, row: 13, amount: 1 }]);
  expect(twice.map((entry) => entry.id)).toEqual(["current", "13-13", "13", "all"]);
});

it("finds the markers with their sheet row and amount, and skips one with no amount", () => {
  const text = (value: string): Cell => ({ userEnteredValue: { stringValue: value } });
  const row = (cells: Record<number, Cell>): Cell[] => Array.from({ length: 16 }, (_, i) => cells[i] ?? {});
  const grid = [
    row({ 1: text("REPLENISHMENT #12"), 12: { effectiveValue: { numberValue: 31112.4 }, userEnteredValue: { formulaValue: "=N1" } } }),
    row({ 13: { effectiveValue: { numberValue: 5 } } }),
    row({ 5: text("PCF REPLENISHMENT #13"), 12: { userEnteredValue: { numberValue: 5 } } }),
    row({ 1: text("REPLENISHMENT #14") }),
  ];
  expect(replenishmentMarkers(grid, 12)).toEqual([{ number: 12, row: 1, amount: 31112.4 }, { number: 13, row: 3, amount: 5 }]);
});
