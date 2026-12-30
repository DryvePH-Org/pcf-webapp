import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { adminClient, assertSafeTarget, cleanTestData, clientFor, cookiesFor } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);
test.describe.configure({ mode: "serial" });

// One click prints the liquidation on its own paper and the receipts on theirs. The sheets are counted in a real PDF.
test.describe("printing a liquidation with its receipts (desktop)", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, "Uses the desktop layout.");
  let fundId: string;
  let liquidationId: string;
  let voucherId: string;
  const stored: string[] = [];
  const files = () => adminClient().storage.from("liquidation-receipts");

  test.beforeAll(async ({ browser }) => {
    assertSafeTarget();
    await cleanTestData();
    const admin = await clientFor("admin");
    const custodian = await clientFor("custodian");
    const { data: fund } = await adminClient().from("funds").select("id").eq("name", "Main Petty Cash").single();
    fundId = fund!.id;
    await admin.rpc("set_fund_approvers", { p_fund_id: fundId, p_approver_ids: [] });
    expect((await admin.rpc("set_fund_self_approval", { p_fund_id: fundId, p_allowed: true })).error).toBeNull();
    const request = await custodian.rpc("create_budget_request", { p_fund_id: fundId, p_name: "Custodian", p_amount: 900, p_purpose: `Print ${Date.now()}` });
    expect(request.error).toBeNull();
    expect((await custodian.rpc("review_budget_request", { p_id: request.data, p_approve: true, p_note: null })).error).toBeNull();
    const voucher = await custodian.rpc("save_workflow_voucher", {
      p_id: null, p_fund: fundId, p_request: request.data, p_payee: "Custodian", p_date: new Date().toISOString().slice(0, 10),
      p_items: [{ particulars: "Supplies", amount: 900 }], p_number_mode: "none", p_number: null,
    });
    expect(voucher.error).toBeNull();
    voucherId = voucher.data as string;
    expect((await custodian.rpc("release_voucher", { p_id: voucher.data })).error).toBeNull();
    const liquidation = await custodian.rpc("create_liquidation", { p_voucher_id: voucher.data });
    expect(liquidation.error).toBeNull();
    liquidationId = liquidation.data as string;

    // ten expenses with a made-up receipt each: tall, wide and ordinary ones
    const db = adminClient();
    const { data: first } = await db.from("liquidation_items").select("category_id").eq("liquidation_id", liquidationId).limit(1).single();
    expect((await db.from("liquidation_items").delete().eq("liquidation_id", liquidationId)).error).toBeNull();
    const camera = await browser.newPage();
    for (let position = 1; position <= 10; position++) {
      const id = crypto.randomUUID();
      const [width, height] = position === 4 ? [900, 500] : position === 7 ? [400, 1400] : [600, 950];
      await camera.setViewportSize({ width, height });
      await camera.setContent(`<body style="margin:0;border:12px solid #333;box-sizing:border-box;height:100vh;font:32px monospace;padding:20px;background:#fffbe8">SAMPLE RECEIPT ${position}<br>TOTAL 90.00</body>`);
      const path = `${liquidationId}/${id}/${crypto.randomUUID()}.jpg`;
      expect((await files().upload(path, await camera.screenshot({ type: "jpeg" }), { contentType: "image/jpeg" })).error).toBeNull();
      stored.push(path);
      expect((await db.from("liquidation_items").insert({ id, liquidation_id: liquidationId, position, particulars: `Sample expense ${position}`, amount: 90, category_id: first!.category_id, receipt_path: path })).error).toBeNull();
    }
    await camera.close();
  });

  test.afterAll(async () => {
    if (stored.length) await files().remove(stored);
    const admin = await clientFor("admin");
    await admin.rpc("set_fund_self_approval", { p_fund_id: fundId, p_allowed: false });
    await cleanTestData();
  });

  const prints = (page: Page) => page.evaluate(() => (window as unknown as { prints: number }).prints);
  async function sheets(page: Page, name: string) {
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    if (process.env.E2E_PRINT_DIR) writeFileSync(`${process.env.E2E_PRINT_DIR}/${name}.pdf`, pdf);
    const text = pdf.toString("latin1");
    const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)/.exec(text)!;
    return { count: text.match(/\/Type\s*\/Page\b(?!s)/g)!.length, size: [Math.round(Number(box[1])), Math.round(Number(box[2]))] };
  }

  test("prints everything in one click, then only what is chosen", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    await context.addInitScript(() => {
      const w = window as unknown as { prints: number };
      w.prints = 0;
      localStorage.setItem("pcf:chewy-greeted", "1"); // the pet has said hello on this device: its bubble is a dialog too
      window.print = () => { w.prints += 1; };
    });
    const page = await context.newPage();
    await page.goto(`/liquidations/${liquidationId}`);

    // one click: the form, then nine receipts, then the tenth
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => prints(page), { timeout: 20_000 }).toBe(1);
    expect(await sheets(page, "everything")).toEqual({ count: 3, size: [595, 842] });

    // without the form, without two receipts, on short bond
    await page.getByRole("button", { name: "Choose what to print" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("status")).toHaveText("Liquidation paper + 2 receipt sheets");
    await dialog.getByLabel("Liquidation form").uncheck();
    await dialog.getByLabel(/#2 Sample expense 2/).uncheck();
    await dialog.getByLabel(/#10 Sample expense 10/).uncheck();
    await dialog.getByLabel("Paper").selectOption("short");
    await expect(dialog.getByRole("status")).toHaveText("1 receipt sheet");
    if (process.env.E2E_PRINT_DIR) await page.screenshot({ path: `${process.env.E2E_PRINT_DIR}/dialog.png` });
    await dialog.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => prints(page), { timeout: 20_000 }).toBe(2);
    await expect(dialog).toBeHidden();
    expect(await sheets(page, "chosen")).toEqual({ count: 1, size: [612, 792] });

    // the next print has everything again; only the paper is remembered
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => prints(page), { timeout: 20_000 }).toBe(3);
    expect(await sheets(page, "again")).toEqual({ count: 3, size: [612, 792] });
    await context.close();
  });

  test("a receipt that does not load is named and nothing is printed", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    await context.addInitScript(() => {
      const w = window as unknown as { prints: number };
      w.prints = 0;
      localStorage.setItem("pcf:chewy-greeted", "1"); // the pet has said hello on this device: its bubble is a dialog too
      window.print = () => { w.prints += 1; };
    });
    const page = await context.newPage();
    await page.goto(`/liquidations/${liquidationId}`);
    await page.route((url) => url.pathname.includes(stored[2]), (route) => route.abort());
    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect(page.getByText("Not printed: the picture of #3 did not load.")).toBeVisible();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await prints(page)).toBe(0);
    await context.close();
  });

  test("a PDF receipt is listed first on a phone, and large receipts go four on a sheet", async ({ browser, baseURL }) => {
    const db = adminClient();
    const id = crypto.randomUUID();
    const path = `${liquidationId}/${id}/${crypto.randomUUID()}.pdf`;
    expect((await files().upload(path, Buffer.from("%PDF-1.4 sample"), { contentType: "application/pdf" })).error).toBeNull();
    stored.push(path);
    const { data: line } = await db.from("liquidation_items").select("category_id").eq("liquidation_id", liquidationId).limit(1).single();
    expect((await db.from("liquidation_items").insert({ id, liquidation_id: liquidationId, position: 11, particulars: "Sample hotel bill", amount: 90, category_id: line!.category_id, receipt_path: path })).error).toBeNull();

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies(await cookiesFor("custodian", baseURL!));
    await context.addInitScript(() => {
      const w = window as unknown as { prints: number };
      w.prints = 0;
      localStorage.setItem("pcf:chewy-greeted", "1"); // the pet has said hello on this device: its bubble is a dialog too
      window.print = () => { w.prints += 1; };
    });
    const page = await context.newPage();
    await page.goto(`/liquidations/${liquidationId}`);
    await page.getByRole("button", { name: "Print", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: "#11 Sample hotel bill (PDF)" })).toBeVisible();
    expect(await prints(page)).toBe(0);
    await expect(dialog.getByRole("button", { name: "Print", exact: true })).toBeInViewport({ ratio: 1 });
    if (process.env.E2E_PRINT_DIR) await page.screenshot({ path: `${process.env.E2E_PRINT_DIR}/phone.png` });
    await dialog.getByLabel("Receipt size").selectOption("large");
    await expect(dialog.getByRole("status")).toHaveText("Liquidation paper + 3 receipt sheets");
    await dialog.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => prints(page), { timeout: 20_000 }).toBe(1);
    await expect(page.getByText("Printed separately: #11 (PDF)")).toBeAttached();
    expect((await sheets(page, "large")).count).toBe(4);

    // the voucher still prints on one sheet
    await page.goto(`/vouchers/${voucherId}`);
    await expect(page.getByRole("button", { name: "Print", exact: true })).toBeVisible();
    expect((await sheets(page, "voucher")).count).toBe(1);
    await context.close();
  });
});
