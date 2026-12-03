import { expect, test, type Browser } from "@playwright/test";

import { adminClient, assertSafeTarget, cookiesFor, type Role } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);
test.describe.configure({ mode: "serial" });

async function pageAs(browser: Browser, role: Role, baseURL: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addCookies(await cookiesFor(role, baseURL));
  return context.newPage();
}

test.describe("a sheet that was not read for days (desktop)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "Uses the desktop layout.");
  let before: { enabled: boolean; last_synced_at: string | null } | null = null;

  test.beforeAll(async () => {
    assertSafeTarget();
    const db = adminClient();
    before = (await db.from("sheet_workbooks").select("enabled, last_synced_at").eq("id", "operations").single()).data;
    const fiveDaysAgo = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const saved = await db.from("sheet_workbooks").update({ enabled: true, last_synced_at: fiveDaysAgo, refresh_until: null, sync_error: null }).eq("id", "operations");
    expect(saved.error).toBeNull();
  });

  test.afterAll(async () => {
    if (before) await adminClient().from("sheet_workbooks").update(before).eq("id", "operations");
  });

  test("accounting sees the age in amber, the Read the sheet now button, and a number on the menu", async ({ browser, baseURL }) => {
    const page = await pageAs(browser, "accounting", baseURL!);
    await page.goto("/accounting");
    const card = page.getByText("Read 5 days ago").first();
    await expect(card).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Edits made by hand in the sheet since then are not in the app yet/).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Read the sheet now" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^Accounting/ }).getByLabel(/waiting for you/)).toBeVisible({ timeout: 20000 });
  });

  test("a sheet read a moment ago shows no warning", async ({ browser, baseURL }) => {
    await adminClient().from("sheet_workbooks").update({ last_synced_at: new Date().toISOString() }).eq("id", "operations");
    const page = await pageAs(browser, "accounting", baseURL!);
    await page.goto("/accounting");
    await expect(page.getByText("Read just now").first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/not in the app yet/)).toHaveCount(0);
  });
});
