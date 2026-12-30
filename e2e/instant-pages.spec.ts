import { expect, test, type Page } from "@playwright/test";

import { assertSafeTarget, cookiesFor, type Role } from "./helpers";

// A tap answers at once: the place it goes to is marked in the menu and a skeleton of that page shows while it loads.
// The page's data is held back here, as on a slow line, so the moment in between can be seen.

async function open(page: Page, role: Role, path: string, baseURL: string) {
  assertSafeTarget();
  await page.context().addCookies(await cookiesFor(role, baseURL));
  await page.addInitScript(() => localStorage.setItem("pcf:chewy-greeted", "1"));
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.route(/_rsc=/, async (route) => {
    // what is fetched ahead of a tap is not the page itself
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((done) => setTimeout(done, 1500));
    await route.continue().catch(() => undefined);
  });
}

const skeleton = (page: Page) => page.locator("main [data-slot=skeleton]").first();

async function answersAtOnce(page: Page, tap: () => Promise<void>, title: string | RegExp) {
  await tap();
  await expect(skeleton(page)).toBeVisible({ timeout: 700 });
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(page.locator("main [data-slot=skeleton]")).toHaveCount(0);
}

test("a page of the menu, and a page inside the same part of the app", async ({ page, baseURL }, info) => {
  test.skip(info.project.name.includes("mobile"), "the menu at the side is for wide screens");
  await open(page, "custodian", "/dashboard", baseURL!);
  await answersAtOnce(page, () => page.getByRole("link", { name: "Replenishments", exact: true }).first().click(), /replenishment/i);
  await answersAtOnce(page, () => page.locator('main a[href="/replenishments/summary"]').click(), /summary/i);
});

test("a tab keeps the page and shows the list as loading", async ({ page, baseURL }) => {
  await open(page, "custodian", "/advances", baseURL!);
  const title = page.getByRole("heading", { level: 1 });
  await page.locator('main a[href="/advances?stage=ready"]').click();
  await expect(skeleton(page)).toBeVisible({ timeout: 700 });
  await expect(title).toBeVisible();
  await expect(page).toHaveURL(/stage=ready/);
  await expect(page.locator("main [data-slot=skeleton]")).toHaveCount(0);
});

test("a search stays inside the app and shows the list as loading", async ({ page, baseURL }) => {
  await open(page, "custodian", "/advances", baseURL!);
  await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
  await page.getByRole("searchbox").fill("taxi");
  await page.getByRole("searchbox").press("Enter");
  await expect(skeleton(page)).toBeVisible({ timeout: 700 });
  await expect(page).toHaveURL(/q=taxi/);
  await expect(page.locator("main [data-slot=skeleton]")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
});

test("a link in a menu that closes when tapped", async ({ page, baseURL }) => {
  await open(page, "custodian", "/advances", baseURL!);
  await page.getByRole("button", { name: /^Notifications/ }).locator("visible=true").first().click();
  await answersAtOnce(page, () => page.getByRole("menuitem", { name: /see all|all notifications/i }).click(), /notifications/i);
});

test("opened from further down a list, the skeleton starts at the top; Back returns to the same spot", async ({ page, baseURL }, info) => {
  test.skip(!info.project.name.includes("mobile"), "the list is long enough to scroll on a phone");
  await open(page, "custodian", "/advances", baseURL!);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const link = page.locator('main a[href^="/requests/"], main a[href^="/vouchers/"], main a[href^="/liquidations/"]').locator("visible=true").last();
  test.skip((await link.count()) === 0, "no cash advance to open");
  await link.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await link.click();
  await page.waitForURL(/\/(requests|vouchers|liquidations)\//);
  await expect(skeleton(page)).toBeVisible({ timeout: 700 });
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await expect(page.locator("main [data-slot=skeleton]")).toHaveCount(0);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before - 120);
});
