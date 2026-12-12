import { describe, expect, it } from "vitest";
import { departmentChoices } from "@/lib/departments";

describe("departmentChoices", () => {
  const me = "me";
  it("puts this person's departments first, most recent first, then the rest by use", () => {
    const rows = [
      { department: "Buying", owner_id: me },
      { department: "Selling", owner_id: "a" },
      { department: "Operations", owner_id: me },
      { department: "Selling", owner_id: "b" },
      { department: "Docs", owner_id: "c" },
      { department: "Buying", owner_id: me },
    ];
    expect(departmentChoices(rows, me)).toEqual(["Buying", "Operations", "Selling", "Docs"]);
  });

  it("joins the same department typed differently, keeping the spelling used most", () => {
    const rows = [
      { department: "ops", owner_id: "a" },
      { department: "OPS", owner_id: "b" },
      { department: " OPS ", owner_id: "c" },
      { department: "", owner_id: "d" },
      { department: null, owner_id: "e" },
    ];
    expect(departmentChoices(rows, me)).toEqual(["OPS"]);
  });
});
