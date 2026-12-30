import { expect, test, type Page } from "@playwright/test";

import { cookiesFor } from "./helpers";

// On a phone a form's own bar takes the place of the bottom menu: both together once covered half of a small screen.
const covered = (page: Page) =>
  page.evaluate(() => {
    let top = innerHeight;
    for (const element of document.querySelectorAll("main *, nav")) {
      const style = getComputedStyle(element);
      if (!/sticky|fixed/.test(style.position) || style.visibility === "hidden") continue;
      const box = element.getBoundingClientRect();
      if (box.height && box.bottom > innerHeight * 0.6 && box.top < innerHeight && box.width > innerWidth * 0.6) top = Math.min(top, box.top);
    }
    return (innerHeight - top) / innerHeight;
  });

for (const [path, most] of [["/vouchers/new", 0.24], ["/requests/new?mode=form", 0.15]] as const)
  test(`on a small phone the bar of ${path} leaves the form in sight`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    const page = await context.newPage();
    // Chewy's one-time greeting can open over the link
    await page.addInitScript(() => localStorage.setItem("pcf:chewy-greeted", "1"));
    await page.goto(path);
    const menu = page.getByRole("navigation", { name: "Primary" });
    await expect(page.locator("html[data-action-bar]")).toHaveCount(1, { timeout: 15000 });
    await expect(menu).toBeHidden();
    await expect.poll(() => covered(page)).toBeLessThan(most);

    // leaving the form brings the menu back
    await page.getByRole("link", { name: "Cash advances" }).first().click();
    await page.waitForURL(/\/advances/);
    await expect(menu).toBeVisible();
    await context.close();
  });
