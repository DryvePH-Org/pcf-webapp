import { describe, expect, it } from "vitest";

import { pisoSays } from "@/lib/piso";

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
