import { expect, test, type Browser } from "@playwright/test";

import { adminClient, assertSafeTarget, cleanTestData, clientFor, cookiesFor, fillBudgetRequest, sendBudgetRequest, type Role } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);
test.describe.configure({ mode: "serial" });

async function pageAs(browser: Browser, role: Role, baseURL: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies(await cookiesFor(role, baseURL));
  return context.newPage();
}

test.describe("a custodian's own request goes to the fund approver (desktop)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "Uses the desktop layout.");
  let fundId: string;
  let requestId: string;

  test.beforeAll(async () => {
    assertSafeTarget();
    await cleanTestData();
    const { data: fund } = await adminClient().from("funds").select("id").eq("name", "Main Petty Cash").single();
    fundId = fund!.id;
    const approver = (await (await clientFor("approver")).auth.getUser()).data.user!.id;
    const { error } = await (await clientFor("admin")).rpc("set_fund_approvers", {
      p_fund_id: fundId,
      p_approver_ids: [approver],
    });
    expect(error).toBeNull();
  });

  test.afterAll(async () => {
    await (await clientFor("admin")).rpc("set_fund_approvers", { p_fund_id: fundId, p_approver_ids: [] });
  });

  test("the request form names the approver and the custodian cannot review it", async ({ browser, baseURL }) => {
    const page = await pageAs(browser, "custodian", baseURL!);
    await fillBudgetRequest(page, "900", `E2E custodian own request ${Date.now()}`);
    await expect(page.getByText(/the fund approver reviews it/i)).toBeVisible();
    await sendBudgetRequest(page);
    await page.waitForURL(/\/requests\/[0-9a-f-]{36}$/);
    requestId = page.url().split("/").pop()!;
    await expect(page.getByText(/is reviewed by the fund approver/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  });

  test("the custodian cannot approve and release her own request", async () => {
    const custodian = await clientFor("custodian");
    const { error } = await custodian.rpc("approve_and_release_request", { p_id: requestId });
    expect(error).not.toBeNull();
    const { data } = await adminClient().from("budget_requests").select("status").eq("id", requestId).single();
    expect(data?.status).toBe("submitted");
  });

  test("the assigned approver reviews it and releases the cash", async ({ browser, baseURL }) => {
    const page = await pageAs(browser, "approver", baseURL!);
    await page.goto(`/requests/${requestId}`);
    await expect(page.getByRole("heading", { name: /^Approve ₱[\d,]+ for .+\?$/ })).toBeVisible();
    await page.getByRole("button", { name: "Approve and release cash" }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Approve/ }).click();
    // one tap: the voucher is made by itself and opens
    await page.waitForURL(/\/vouchers\/[0-9a-f-]{36}/);
  });

  test("an administrator sees and edits the assigned approver on the fund page", async ({ browser, baseURL }) => {
    const page = await pageAs(browser, "admin", baseURL!);
    await page.goto("/funds");
    await expect(page.getByText("Assigned approver").first()).toBeVisible();
    await page.getByRole("button", { name: "Assign approvers" }).first().click();
    await expect(page.getByRole("dialog").getByText(/reviews budget requests made by a custodian/i)).toBeVisible();
  });
});
