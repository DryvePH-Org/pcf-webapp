import { describe, expect, it } from "vitest";

import { sheetCase } from "@/lib/sheet-case";

describe("sheetCase", () => {
  it.each([
    ["juan dela cruz", "JUAN DELA CRUZ"],
    ["Gas for Van", "GAS FOR VAN"],
    ["  grab   to makati  ", "GRAB TO MAKATI"],
    ["McDonald's iPhone 15", "MCDONALD'S IPHONE 15"],
    ["abc 1234", "ABC 1234"],
    ["n/a", "N/A"],
    ["or-0012a", "OR-0012A"],
    ["peña", "PEÑA"],
    ["", ""],
  ])("%s -> %s", (input, expected) => expect(sheetCase(input)).toBe(expected));
});
