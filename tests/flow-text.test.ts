import { describe, expect, it } from "vitest";

import { ROLE_FLOW, WHOLE_FLOW, requesterStep } from "@/lib/flow-text";
import { ALL_ROLES } from "@/lib/permissions";

describe("the flow card", () => {
  it("has a short flow for every role, in English and Tagalog", () => {
    for (const role of ALL_ROLES) {
      const flow = ROLE_FLOW[role];
      expect(flow.steps.length).toBeGreaterThanOrEqual(4);
      expect(flow.steps.length).toBeLessThanOrEqual(5);
      for (const text of [flow.title, ...flow.steps]) {
        expect(text.en.trim()).not.toBe("");
        expect(text.tl.trim()).not.toBe("");
        expect(text.tl).not.toBe(text.en);
      }
    }
    for (const flow of WHOLE_FLOW) for (const step of flow.steps) expect(step.tl && step.who.tl).toBeTruthy();
  });

  it("puts a requester on the receipts step while an advance is out, on the cash step while a request is open", () => {
    expect(requesterStep({ outstanding: true, openRequest: true })).toBe(2);
    expect(requesterStep({ outstanding: false, openRequest: true })).toBe(1);
    expect(requesterStep({ outstanding: false, openRequest: false })).toBeNull();
  });
});
