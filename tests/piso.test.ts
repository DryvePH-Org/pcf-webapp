import { describe, expect, it } from "vitest";

import { pisoHello, pisoHelps, pisoSays } from "@/lib/piso";

const calm = { waiting: 0, waitingHref: null, receiptsDue: false, night: false };

describe("what Piso says", () => {
  it("is alert, and points the way, when something waits for you", () => {
    const says = pisoSays({ ...calm, waiting: 3, waitingHref: "/liquidations" }, "en");
    expect(says.mood).toBe("alert");
    expect(says.text).toBe("3 things need you.");
    expect(says.link).toEqual({ href: "/liquidations", label: "Show me" });
    expect(pisoSays({ ...calm, waiting: 1, waitingHref: "/requests" }, "tl").text).toBe("1 bagay ang naghihintay sa'yo.");
  });

  it("reminds a requester whose cash is out to send receipts, first", () => {
    const says = pisoSays({ ...calm, waiting: 2, waitingHref: "/requests", receiptsDue: true }, "en");
    expect(says.mood).toBe("alert");
    expect(says.link?.href).toBe("/liquidations");
  });

  it("naps at night when nothing waits, and only then", () => {
    expect(pisoSays({ ...calm, night: true }, "en").mood).toBe("sleepy");
    expect(pisoSays({ ...calm, night: true, waiting: 1, waitingHref: "/x" }, "en").mood).toBe("alert");
    expect(pisoSays(calm, "en").mood).toBe("idle");
  });
});

describe("Piso introduces itself and offers help", () => {
  it("says its name, in English and Tagalog", () => {
    expect(pisoHello("en")).toBe("Hi! I'm Piso, your petty cat assistant.");
    expect(pisoHello("tl")).toContain("Ako si Piso");
  });

  it("offers each person the shortcuts they use most", () => {
    expect(pisoHelps("requester", "en").map((h) => h.href)).toEqual(["/requests/new", "/liquidations"]);
    expect(pisoHelps("custodian", "en").map((h) => h.href)).toContain("/replenishments");
    expect(pisoHelps("approver", "en").map((h) => h.href)).toContain("/monitor");
    expect(pisoHelps("approver", "tl")[0].label).toBe("Bantayan ang mga fund");
  });
});
