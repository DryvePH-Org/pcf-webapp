import { expect, test } from "@playwright/test";

import { adminClient, assertSafeTarget, cleanTestData, clientFor, cookiesFor } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);
test.describe.configure({ mode: "serial" });

const FUND = "Trail Test";
const STEPS = "Where it is";
const PAPERS = "The papers of this advance";

async function removeTestFund() {
  const db = adminClient();
  const { data: funds } = await db.from("funds").select("id").eq("name", FUND);
  for (const { id } of funds ?? []) {
    for (const table of ["fund_counters", "fund_custodians", "fund_approvers", "fund_expense_tags"]) {
      const { error } = await db.from(table).delete().eq("fund_id", id);
      if (error) throw new Error(`${table}: ${error.message}`);
    }
    const { error } = await db.from("funds").delete().eq("id", id);
    if (error) throw new Error(`funds: ${error.message}`);
  }
}

// An employee who cannot use the website gets cash; the fund's custodian files the liquidation for them.
test.describe("a custodian files the liquidation for an employee (desktop)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "Uses the desktop layout.");
  let voucherId: string;
  let requestId: string;

  test.beforeAll(async () => {
    assertSafeTarget();
    await cleanTestData();
    await removeTestFund();
    const db = adminClient();
    const created = await db.from("funds").insert({ name: FUND, amount: 5000, per_txn_limit: 1000, approval_threshold: 3000, sheet_ledger: false }).select("id").single();
    expect(created.error).toBeNull();
    const fundId = created.data!.id as string;
    const admin = await clientFor("admin");
    const custodian = await clientFor("custodian");
    const employee = await clientFor("accounting");
    expect((await admin.rpc("set_fund_custodians", { p_fund_id: fundId, p_custodian_ids: [(await custodian.auth.getUser()).data.user!.id] })).error).toBeNull();
    expect((await admin.rpc("set_fund_expense_tags", { p_fund: fundId, p_tags: ["MEALS"] })).error).toBeNull();
    // the employee asks; the custodian approves, prepares the voucher and releases the cash
    const request = await employee.rpc("create_budget_request", { p_fund_id: fundId, p_name: "Employee", p_amount: 900, p_purpose: `Filed for ${Date.now()}` });
    expect(request.error).toBeNull();
    requestId = request.data as string;
    expect((await custodian.rpc("review_budget_request", { p_id: request.data, p_approve: true, p_note: null })).error).toBeNull();
    const voucher = await custodian.rpc("save_workflow_voucher", {
      p_id: null, p_fund: fundId, p_request: request.data, p_payee: "Employee", p_date: new Date().toISOString().slice(0, 10),
      p_items: [{ particulars: "Supplies", amount: 900 }], p_number_mode: "none", p_number: null,
    });
    expect(voucher.error).toBeNull();
    voucherId = voucher.data as string;
    expect((await custodian.rpc("release_voucher", { p_id: voucherId })).error).toBeNull();
  });

  test.afterAll(async () => {
    await cleanTestData();
    await adminClient().from("notifications").delete().in("event", ["liquidation.filed_for_you", "audit.self_approval"]);
    await removeTestFund();
  });

  test("the page of an advance shows its steps, and every paper that exists opens", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    const page = await context.newPage();
    const steps = page.getByRole("list", { name: STEPS });
    const papers = page.getByRole("navigation", { name: PAPERS });
    await page.goto(`/requests/${requestId}`, { waitUntil: "networkidle" });
    await expect(steps.locator('[aria-current="step"]')).toContainText("Liquidation");
    await expect(papers.getByRole("link", { name: "Request" })).toHaveAttribute("aria-current", "page");
    // no receipts yet: no way to them
    await expect(papers.getByRole("link", { name: "Liquidation" })).toHaveCount(0);

    await papers.getByRole("link", { name: "Voucher" }).click();
    await page.waitForURL(/\/vouchers\//);
    await expect(papers.getByRole("link", { name: "Voucher" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText(/released the cash/)).toBeVisible();
    await papers.getByRole("link", { name: "Request" }).click();
    await page.waitForURL(new RegExp(`/requests/${requestId}`));

    // the receipts get their own tab once they are started
    await page.goto(`/vouchers/${voucherId}`);
    await page.getByRole("button", { name: /File liquidation for/ }).click();
    await page.getByRole("button", { name: /Normal Liquidation/ }).click();
    await page.waitForURL(/\/liquidations\//);
    await expect(papers.getByRole("link", { name: "Liquidation" })).toHaveAttribute("aria-current", "page");
    await papers.getByRole("link", { name: "Request" }).click();
    await page.waitForURL(new RegExp(`/requests/${requestId}`));
    await expect(papers.getByRole("link", { name: "Liquidation" })).toBeVisible();
    await context.close();
  });

  test("phone: what to do now is at the top, the papers are easy to tap and nothing scrolls sideways", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    // Chewy greets a first visit by opening over the top of the page, which would swallow a tap
    await context.addInitScript(() => window.localStorage.setItem("pcf:chewy-greeted", "1"));
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    const page = await context.newPage();
    await page.goto(`/requests/${requestId}`, { waitUntil: "networkidle" });
    const now = await page.getByRole("heading", { level: 2 }).first().boundingBox();
    const steps = await page.getByRole("list", { name: STEPS }).boundingBox();
    expect(now!.y).toBeLessThan(steps!.y);
    expect(now!.y).toBeLessThan(300);
    const voucherLink = page.getByRole("navigation", { name: PAPERS }).getByRole("link", { name: "Voucher" });
    expect((await voucherLink.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await voucherLink.click();
    await page.waitForURL(/\/vouchers\//);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await context.close();
  });

  test("the old lists open the one list, with a single line for the advance", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    const page = await context.newPage();
    for (const [old, now] of [["/requests", /\/advances$/], ["/vouchers?status=released", /\/advances\?stage=out$/], ["/liquidations?status=draft", /\/advances\?stage=out$/]] as const) {
      await page.goto(old, { waitUntil: "networkidle" });
      await expect(page).toHaveURL(now);
      await expect(page.locator("main").locator(`a[href="/vouchers/${voucherId}"], a[href="/requests/${requestId}"], a[href^="/liquidations/"]`)).toHaveCount(1);
    }
    await context.close();
  });
});
