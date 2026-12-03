import { createServer, type Server } from "node:http";
import { expect, test, type Browser } from "@playwright/test";

import { adminClient, assertSafeTarget, cleanTestData, clientFor, cookiesFor, type Role } from "./helpers";

// Needs the app to be started with GROQ_API_BASE=http://127.0.0.1:<E2E_FAKE_GROQ_PORT> and any GROQ_API_KEY, so the
// reading service is this spec's own stand-in and no real receipt is ever sent anywhere.
const PORT = Number(process.env.E2E_FAKE_GROQ_PORT);
test.skip(
  process.env.E2E_AUTHENTICATED !== "true" || !PORT,
  "Set E2E_AUTHENTICATED=true and E2E_FAKE_GROQ_PORT (the app must use it as GROQ_API_BASE).",
);
test.describe.configure({ mode: "serial" });

// 1x1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function pageAs(browser: Browser, role: Role, baseURL: string) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
  await context.addCookies(await cookiesFor(role, baseURL));
  return context.newPage();
}

test.describe("Extract all receipts (desktop)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "Uses the desktop layout.");
  let fake: Server;
  let mode: "unclear" | "limit-once" | "normal" = "unclear";
  let limited = false;
  let active = 0;
  let maxActive = 0;
  const starts: number[] = [];
  let liquidationId: string;

  test.beforeAll(async () => {
    assertSafeTarget();
    fake = createServer((request, response) => {
      active++;
      maxActive = Math.max(maxActive, active);
      request.resume();
      request.on("end", () => {
        setTimeout(() => {
          active--;
          if (mode === "limit-once" && !limited) {
            limited = true;
            response.writeHead(429, { "retry-after": "26", "content-type": "application/json" });
            response.end(JSON.stringify({ error: { message: "rate limited" } }));
            return;
          }
          starts.push(Date.now());
          const reading =
            mode === "unclear"
              ? { supplier: "", tin: "", amount: "", expense_date: "" }
              : // an amount and a date that must never reach the form
                { supplier: `FAKE SUPPLIER ${starts.length}`, tin: "123-456-789-000", amount: "99999.00", expense_date: "2020-01-01" };
          const high = { supplier: "high", tin: "high", tag: "high", expense_date: "high", plate: "high", receipt_number: "high", amount: "high" };
          response.writeHead(200, { "content-type": "application/json" });
          response.end(
            JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ tag: "", plate: "", receipt_number: "", warnings: [], tax_status: "unknown", tax_status_evidence: "", confidence: high, ...reading }) } }] }),
          );
        }, 300);
      });
    });
    await new Promise<void>((resolve) => fake.listen(PORT, "127.0.0.1", resolve));

    await cleanTestData();
    const admin = await clientFor("admin");
    const custodian = await clientFor("custodian");
    const { data: fund } = await adminClient().from("funds").select("id").eq("name", "Main Petty Cash").single();
    await admin.rpc("set_fund_approvers", { p_fund_id: fund!.id, p_approver_ids: [] });
    expect((await admin.rpc("set_fund_self_approval", { p_fund_id: fund!.id, p_allowed: true })).error).toBeNull();
    const request = await custodian.rpc("create_budget_request", { p_fund_id: fund!.id, p_name: "Custodian", p_amount: 900, p_purpose: `Extract all ${Date.now()}` });
    expect(request.error).toBeNull();
    expect((await custodian.rpc("review_budget_request", { p_id: request.data, p_approve: true, p_note: null })).error).toBeNull();
    const voucher = await custodian.rpc("save_workflow_voucher", {
      p_id: null, p_fund: fund!.id, p_request: request.data, p_payee: "Custodian", p_date: new Date().toISOString().slice(0, 10),
      p_items: [{ particulars: "Supplies", amount: 900 }], p_number_mode: "none", p_number: null,
    });
    expect(voucher.error).toBeNull();
    expect((await custodian.rpc("release_voucher", { p_id: voucher.data })).error).toBeNull();
    const liquidation = await custodian.rpc("create_liquidation", { p_voucher_id: voucher.data });
    expect(liquidation.error).toBeNull();
    liquidationId = liquidation.data as string;
    const filing = (await adminClient().from("liquidations").select("filing_date").eq("id", liquidationId).single()).data!.filing_date;
    expect((await custodian.rpc("save_liquidation", {
      p_id: liquidationId, p_department: "Ops", p_filing_date: filing,
      p_items: [100, 200, 300].map((amount) => ({ id: crypto.randomUUID(), particulars: `Item ${amount}`, amount, no_receipt_reason: "No receipt" })), p_unspent_reason: "Change",
    })).error).toBeNull();
    expect((await custodian.rpc("submit_liquidation", { p_id: liquidationId })).error).toBeNull();
  });

  test.afterAll(async () => {
    fake.closeAllConnections();
    await new Promise((resolve) => fake.close(resolve));
    const admin = await clientFor("admin");
    const { data: fund } = await adminClient().from("funds").select("id").eq("name", "Main Petty Cash").single();
    await admin.rpc("set_fund_self_approval", { p_fund_id: fund!.id, p_allowed: false });
  });

  test("the pictures are read one at a time, with a pause, only the supplier and TIN are filled, and the amount and date stay", async ({ browser, baseURL }) => {
    test.setTimeout(180000);
    const page = await pageAs(browser, "custodian", baseURL!);
    await page.goto(`/liquidations/${liquidationId}`);
    await expect(page.getByText("Receipt entry 3")).toBeVisible();

    // attach a picture to each entry; the reading finds nothing clear, so supplier and TIN stay empty
    const inputs = page.locator("input[type=file]");
    for (let i = 0; i < 3; i++) {
      await inputs.nth(i).setInputFiles({ name: `r${i}.png`, mimeType: "image/png", buffer: PNG });
      await expect(page.getByText("Photo attached").nth(i)).toBeVisible({ timeout: 20000 });
      await expect(page.getByRole("button", { name: "Read supplier and TIN" }).nth(i)).toBeVisible();
    }
    const amounts = await page.getByLabel(/^Receipt amount/).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
    const dates = await page.getByLabel(/^Transaction \/ liquidation date/).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
    await expect(page.getByRole("button", { name: /^Extract all receipts \(3\)/ })).toBeEnabled();

    // now the reading finds a supplier and TIN; the first answer is "slow down" (26 seconds), which the queue waits out
    mode = "limit-once";
    starts.length = 0;
    maxActive = 0;
    await page.getByRole("button", { name: /^Extract all receipts \(3\)/ }).click();
    await expect(page.getByText(/Reading receipt 1 of 3/)).toBeVisible();
    await expect(page.getByText("Waiting in line").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
    await expect(page.getByText(/asked for a short pause/)).toBeVisible({ timeout: 20000 });
    mode = "normal";
    await expect(page.getByText(/Finished: 3 filled in/)).toBeVisible({ timeout: 120000 });

    // one at a time, with a real pause between the pictures
    expect(maxActive).toBe(1);
    expect(starts).toHaveLength(3);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(5000);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(5000);

    // supplier and TIN filled; amount and date exactly as before
    for (let i = 0; i < 3; i++) {
      await expect(page.getByLabel(/^Supplier$/).nth(i)).toHaveValue(/^FAKE SUPPLIER \d$/);
      await expect(page.getByLabel(/^Supplier TIN or NON VAT$/).nth(i)).toHaveValue("123-456-789-000");
    }
    expect(await page.getByLabel(/^Receipt amount/).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))).toEqual(amounts);
    expect(await page.getByLabel(/^Transaction \/ liquidation date/).evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value))).toEqual(dates);
    await expect(page.getByText("Filled in").first()).toBeVisible();
    // nothing left to read: the button is off
    await expect(page.getByRole("button", { name: /^Extract all receipts \(0\)/ })).toBeDisabled();
  });
});
