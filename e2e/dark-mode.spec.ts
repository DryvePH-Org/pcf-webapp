import { expect, test } from "@playwright/test";

import { cookiesFor } from "./helpers";

const back = "rgb(244, 244, 241)";
const dark = "rgb(17, 19, 18)";
const colour = () => getComputedStyle(document.body).backgroundColor;

test("dark is chosen in the account menu, stays after a reload, and never reaches the paper", async ({ browser, baseURL }) => {
  // a dark device alone changes nothing: people switch it on themselves
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 390, height: 844 } });
  await context.addCookies(await cookiesFor("custodian", baseURL!));
  const page = await context.newPage();
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  expect(await page.evaluate(colour)).toBe(back);

  await page.locator("header").getByRole("button").last().click();
  await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await expect.poll(() => page.evaluate(colour)).toBe(dark);
  await page.reload();
  expect(await page.evaluate(colour)).toBe(dark);

  // on paper every colour is the one it has when the app is light
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  const paper = () => page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return ["--card", "--foreground", "--muted-foreground", "--border", "--primary", "--brand-text", "--wait", "--late"].map((name) => style.getPropertyValue(name).trim()).concat(style.colorScheme);
  });
  const fromDark = await paper();
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  expect(fromDark).toEqual(await paper());
  await context.close();
});

test("Auto follows the device", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  await context.addCookies([...(await cookiesFor("custodian", baseURL!)), { name: "pcf-theme", value: "auto", url: baseURL! }]);
  const page = await context.newPage();
  await page.goto("/dashboard");
  expect(await page.evaluate(colour)).toBe(dark);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await page.evaluate(colour)).toBe(back);
  await context.close();
});
