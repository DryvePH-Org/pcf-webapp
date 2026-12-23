import { expect, test, type Page } from "@playwright/test";

import { isChristmas } from "../src/lib/season";
import { assertSafeTarget, clientFor, cookiesFor } from "./helpers";

// The pet can be picked up, carried over the app and let go; it rides home. A custom-made pet does all of it too, in
// its own colors, dressed for Christmas from 1 December to 6 January.
test.skip(process.env.E2E_AUTHENTICATED !== "true", "Needs the local test database.");

const MINE = { species: "dog", name: "Bantay", colors: { fur: "#7a5cff", second: "#ffe0f0", eyes: "#112233", outline: "#2a1a66" }, size: "big" };
// a person each, so the two screens can be tested at the same time
const who = () => (test.info().project.name === "mobile" ? "accounting" : "custodian");
const SHOTS = process.env.PET_SHOTS;

async function setPet(pet: object) {
  const { error } = await (await clientFor(who())).rpc("set_my_pet", { p_pet: pet });
  if (error) throw new Error(error.message);
}
const floorPet = (page: Page) => page.locator("button[title*='drag to carry']:visible");
const flying = (page: Page) => page.locator("[data-pet-flight]");
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};

async function open(page: Page, baseURL: string) {
  await page.context().addCookies(await cookiesFor(who(), baseURL));
  await page.addInitScript(() => window.localStorage.setItem("pcf:chewy-greeted", "1"));
  await page.goto("/dashboard");
  await expect(floorPet(page)).toBeVisible();
  // the pictures and the ride load once the page is quiet
  await page.waitForLoadState("networkidle");
}
async function lift(page: Page, x: number, y: number) {
  const box = (await floorPet(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await expect(flying(page)).toBeVisible();
}

test.beforeAll(() => assertSafeTarget());
test.afterAll(() => setPet({}));

test("a custom-made pet, dressed for the season, rides home from wherever it is let go", async ({ page, baseURL }) => {
  await setPet(MINE);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, baseURL!);
  const { width, height } = page.viewportSize()!;
  const home = (await floorPet(page).boundingBox())!;
  const phone = width < 1024;
  const party = isChristmas(new Date());
  const fetches = party ? "sleigh" : "car";
  await expect(floorPet(page).locator(".chewy")).toHaveCSS("height", `${home.height * (party ? 1.3 : 1)}px`);
  await shot(page, "floor");
  for (const [name, at, ride] of [["high", 0.2, party ? "parol" : "balloon"], ["middle", 0.5, party ? "cane" : "balloon"], ["low", 0.8, fetches]] as const) {
    await lift(page, width * 0.7, height * at);
    await shot(page, `${name}-held`);
    await page.mouse.up();
    // the phone's pet lives in the top bar, so it is always fetched
    await expect(flying(page).locator(`[style*="rides/${phone ? fetches : ride}.png"]`)).toBeAttached();
    await page.waitForTimeout(1300);
    await shot(page, `${name}-ride`);
    await expect(flying(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(floorPet(page)).toBeVisible();
    const back = (await floorPet(page).boundingBox())!;
    expect(Math.abs(back.y - home.y)).toBeLessThan(2);
    // letting go is not a tap: the menu stays shut
    await expect(page.getByRole("dialog", { name: "Bantay" })).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("it can be caught on the way, and a plain tap still opens its menu", async ({ page, baseURL }) => {
  await setPet({});
  await open(page, baseURL!);
  const { width, height } = page.viewportSize()!;
  await lift(page, width * 0.7, height * 0.2);
  await page.mouse.up();
  await page.waitForTimeout(900);
  const pet = (await flying(page).locator(".touch-none").boundingBox())!;
  await page.mouse.move(pet.x + pet.width / 2, pet.y + pet.height / 2);
  await page.mouse.down();
  await page.mouse.move(width * 0.5, height * 0.4, { steps: 8 });
  await page.waitForTimeout(3500);
  // still in the hand
  await expect(flying(page)).toBeVisible();
  await page.mouse.up();
  await expect(flying(page)).toHaveCount(0, { timeout: 15_000 });
  await floorPet(page).click();
  await expect(page.getByRole("dialog", { name: "Chewy" })).toBeVisible();
});

test("a finger strokes it on its floor, and carries it once it is pulled off", async ({ page, baseURL }) => {
  test.skip(test.info().project.name !== "mobile", "Needs a touch screen.");
  await setPet({});
  await open(page, baseURL!);
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const box = (await floorPet(page).boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await send("touchStart", x, y);
  for (const dx of [8, -8, 10, -10, 8, -8]) await send("touchMove", x + dx, y);
  await expect(flying(page)).toHaveCount(0);
  for (let i = 1; i <= 10; i++) await send("touchMove", x, y + i * 45);
  await expect(flying(page)).toBeVisible();
  // the page stays where it was: carrying is not scrolling
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await send("touchEnd");
  await expect(flying(page).locator('[style*="rides/sleigh.png"], [style*="rides/car.png"]').first()).toBeAttached();
  await expect(flying(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole("dialog", { name: "Chewy" })).toHaveCount(0);
});
