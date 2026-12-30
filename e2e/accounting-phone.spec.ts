import { expect, test } from "@playwright/test";

import { assertSafeTarget, cleanTestData, cookiesFor } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);

test.beforeAll(async () => {
  assertSafeTarget();
  await cleanTestData();
});

// The search, the period and the total come first; the other filters and each workbook open on request.
for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 900 }]] as const) {
  test(`${name}: the filters and the workbooks are closed until asked for`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport, hasTouch: name === "phone", isMobile: name === "phone" });
    await context.addCookies(await cookiesFor("accounting", baseURL!));
    const page = await context.newPage();
    await page.goto("/accounting", { waitUntil: "networkidle" });

    await expect(page.getByLabel("Search expenses")).toBeVisible();
    await expect(page.getByLabel("Workbook", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "All history" })).toHaveAttribute("aria-current", "true");
    await expect(page.getByLabel("Records from")).toBeHidden();
    await page.getByRole("button", { name: /^Filters/ }).click();
    await expect(page.getByLabel("Records from")).toBeVisible();
    await page.getByRole("button", { name: "Hide filters" }).click();
    await expect(page.getByLabel("Records from")).toBeHidden();

    const balances = page.getByRole("region", { name: "Workbook balances" });
    await expect(balances.getByText("Ledger balance").first()).toBeHidden();
    await balances.locator("summary").first().click();
    await expect(balances.getByText("Ledger balance").first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Spending by workbook" })).toBeVisible();
    await context.close();
  });
}

test("a search keeps the filters in use, shows them, and each can be taken off", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addCookies(await cookiesFor("accounting", baseURL!));
  const page = await context.newPage();
  await page.goto("/accounting?classification=CE&period=current", { waitUntil: "networkidle" });
  await page.getByLabel("Search expenses").fill("fuel");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/q=fuel/);
  await expect(page).toHaveURL(/classification=CE/);
  await expect(page).toHaveURL(/period=current/);
  await page.getByRole("link", { name: "Remove: CE" }).click();
  await expect(page).not.toHaveURL(/classification=CE/);
  await expect(page).toHaveURL(/q=fuel/);
  await context.close();
});
