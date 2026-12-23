import { expect, test, type Browser } from "@playwright/test";

import { adminClient, assertSafeTarget, cleanTestData, clientFor, cookiesFor } from "./helpers";

test.skip(
  process.env.E2E_AUTHENTICATED !== "true",
  "Set E2E_AUTHENTICATED=true to run against an isolated database.",
);
test.describe.configure({ mode: "serial" });
// a stand-in microphone, so nothing asks for permission
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

async function open(browser: Browser, baseURL: string, viewport: { width: number; height: number }) {
  const context = await browser.newContext({ viewport, permissions: ["microphone"] });
  await context.addCookies(await cookiesFor("custodian", baseURL));
  return context.newPage();
}

test.beforeAll(async () => {
  assertSafeTarget();
  await cleanTestData();
});

test("someone without a language must pick one; it is saved and not asked again", async ({ browser, baseURL, viewport }) => {
  const page = await open(browser, baseURL!, viewport!);
  const me = (await (await clientFor("custodian")).auth.getUser()).data.user!.id;
  await adminClient().from("profiles").update({ language: null }).eq("id", me);
  await page.goto("/requests");
  const question = page.getByRole("dialog", { name: "Choose your language" });
  await expect(question).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: /Tagalog/ }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole("heading", { name: "Mga budget request" })).toBeVisible();
  const { data } = await adminClient().from("profiles").select("language").eq("id", me).single();
  expect(data?.language).toBe("tl");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Mga budget request" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await adminClient().from("profiles").update({ language: "en" }).eq("id", me);
});

test("a request by voice: choose, speak, check, send", async ({ browser, baseURL, viewport }) => {
  const page = await open(browser, baseURL!, viewport!);
  // different every time: the same request sent twice within seconds is refused
  const purpose = `E2E voice gas ${Date.now()}`;
  await page.route("**/api/requests/voice", (route) =>
    route.request().method() === "GET" ? route.fulfill({ json: { status: "ready" } }) : route.fulfill({ json: { transcript: "1,800 pesos for gas", amount: "1800.00", purpose, fund_id: "" } }),
  );
  await page.goto("/requests");
  await page.getByRole("button", { name: /Request a budget/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Voice it/ }).click();
  await expect(page.getByText("Say these 3 things")).toBeVisible();
  await page.getByRole("button", { name: "Tap to speak" }).click();
  await page.getByRole("button", { name: "Tap when done" }).click();
  await expect(page.getByText("“1,800 pesos for gas”")).toBeVisible();
  await expect(page.getByLabel("How much?")).toHaveValue("1800.00");
  const funds = page.getByRole("group", { name: "Which fund?" });
  if (await funds.isVisible()) await funds.getByRole("button").first().click();
  await page.getByRole("button", { name: "Send request" }).click();
  await page.waitForURL(/\/requests\/[0-9a-f-]{36}$/);
  const { data } = await adminClient().from("budget_requests").select("amount").eq("purpose", purpose);
  expect(data).toEqual([{ amount: 1800 }]);
});

test("when voice is down the form is offered; an amount not heard is asked for", async ({ browser, baseURL, viewport }) => {
  const page = await open(browser, baseURL!, viewport!);
  let status = 502;
  await page.route("**/api/requests/voice", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ json: { status: "ready" } })
      : status === 200
      ? route.fulfill({ json: { transcript: "for gas", amount: "", purpose: "E2E gas", fund_id: "" } })
      : route.fulfill({ status, json: { error: "no" } }),
  );
  const speak = async () => {
    await page.getByRole("button", { name: "Tap to speak" }).click();
    await page.getByRole("button", { name: "Tap when done" }).click();
  };
  await page.goto("/requests/new?mode=voice");
  await speak();
  await expect(page.getByText("Voice is not working right now")).toBeVisible();
  status = 200;
  // the recording was kept: no speaking again
  await expect(page.getByText(/Your recording is kept/)).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("We did not hear the amount. Type it here.")).toBeVisible();
  await page.getByRole("button", { name: "Use the form" }).click();
  await expect(page.getByLabel("What is it for?")).toHaveValue("E2E gas");
  await page.getByLabel("How much?").fill("1,250.50");
  const funds = page.getByRole("group", { name: "Which fund?" });
  if (await funds.isVisible()) await funds.getByRole("button").first().click();
  await page.getByRole("button", { name: "Review request" }).click();
  await expect(page.getByRole("dialog").getByText("₱1,250.50")).toBeVisible();
});

test("when the free limit is reached, it says so before anyone speaks", async ({ browser, baseURL, viewport }) => {
  const page = await open(browser, baseURL!, viewport!);
  await page.route("**/api/requests/voice", (route) => route.fulfill({ json: { status: "busy" } }));
  await page.goto("/requests/new?mode=voice");
  await expect(page.getByText("Voice is busy right now")).toBeVisible();
  await page.getByRole("button", { name: "Fill up the form" }).click();
  await expect(page.getByLabel("How much?")).toBeVisible();
});
