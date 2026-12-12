import { describe, expect, it } from "vitest";
import { cleanPlate, plateInText, withoutPlate } from "@/lib/plate-in-text";

describe("plateInText", () => {
  it("finds car and motorcycle plates written in capitals", () => {
    expect(plateInText("Gasoline NAB 1234")).toBe("NAB 1234");
    expect(plateInText("Car wash ABC123")).toBe("ABC123");
    expect(plateInText("Parking - DAB-4567")).toBe("DAB-4567");
    expect(plateInText("Oil change 1234 AB")).toBe("1234 AB");
  });

  it("finds a plate after the word plate, in any case", () => {
    expect(plateInText("toll fee plate no. nab 1234")).toBe("plate no. nab 1234");
    expect(plateInText("Gas (Plate #ABC1234)")).toBe("Plate #ABC1234");
  });

  it("leaves amounts, units, dates and lower-case words alone", () => {
    for (const text of ["Meals for 2026 team", "PHP 500 load", "VAT 120", "DEC 2026 rental", "Bond paper 500 PCS", "Fuel 20 liters", "Meeting 1030 AM", "license plate holder", "OR 12345"]) {
      expect(plateInText(text), text).toBeNull();
    }
  });
});

describe("cleanPlate and withoutPlate", () => {
  it("moves the plate out of the particulars", () => {
    const text = "Gasoline - NAB1234";
    const found = plateInText(text)!;
    expect(cleanPlate(found)).toBe("NAB 1234");
    expect(withoutPlate(text, found)).toBe("Gasoline");
  });

  it("drops the word plate with it", () => {
    const text = "Toll fee (plate no. nab 1234)";
    const found = plateInText(text)!;
    expect(cleanPlate(found)).toBe("NAB 1234");
    expect(withoutPlate(text, found)).toBe("Toll fee");
  });
});
