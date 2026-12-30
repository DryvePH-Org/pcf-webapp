import { createServerClient } from "@supabase/ssr";
import { expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const PRODUCTION_REFS = ["ltkzkgkvxztjxwqtnklj", "zrnutmybqvmbzxvcdqza"];
const ANY_ID = "00000000-0000-0000-0000-000000000000";

export type Role = "admin" | "custodian" | "approver" | "accounting";

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (expected in .env.local)`);
  return value;
}

// The authenticated specs wipe vouchers, replenishments and cash counts.
export function assertSafeTarget() {
  if (PRODUCTION_REFS.some((ref) => env("NEXT_PUBLIC_SUPABASE_URL").includes(ref))) {
    throw new Error("Refusing to run destructive e2e against production.");
  }
}

export function adminClient() {
  return createClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false } },
  );
}

export function testEmail(role: Role) {
  return `${role}@pcf.local`;
}

// Development seed password only; never use these accounts in production.
export const DEV_PASSWORD = "Phase1-Dev-Passw0rd";

// A signed-in client for calling RPCs directly (test setup and assertions).
export async function clientFor(role: Role): Promise<SupabaseClient> {
  const client = createClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const email = testEmail(role);
  const { error } = await client.auth.signInWithPassword({ email, password: DEV_PASSWORD });
  if (error) throw new Error(`Sign-in failed for ${role}: ${error.message}`);
  return client;
}

// Browser cookies in the exact format @supabase/ssr writes, so the app sees a
// normal password-authenticated session.
export async function cookiesFor(role: Role, baseURL: string) {
  const jar = new Map<string, string>();
  const client = createServerClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (list) => {
          for (const cookie of list) jar.set(cookie.name, cookie.value);
        },
      },
    },
  );
  const email = testEmail(role);
  const { data, error } = await client.auth.signInWithPassword({ email, password: DEV_PASSWORD });
  if (error) throw new Error(`Sign-in failed for ${role}: ${error.message}`);
  // Someone without a language gets the "Choose your language" question over the page.
  await adminClient().from("profiles").update({ language: "en" }).eq("id", data.user!.id).is("language", null);
  return [...jar].map(([name, value]) => ({ name, value, url: baseURL }));
}

export async function cleanTestData() {
  assertSafeTarget();
  const admin = adminClient();
  for (const table of ["grokbot_operations", "sheet_jobs", "sheet_previews", "sheet_rollovers", "liquidation_receipt_lines", "replenishment_items", "cash_settlements", "advance_cancellations", "liquidation_revisions", "liquidation_items", "liquidations", "vouchers", "budget_requests", "replenishments", "cash_counts"]) {
    const { error } = await admin.from(table).delete().neq("id", ANY_ID);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  await admin
    .from("audit_log")
    .delete()
    .in("entity_type", ["replenishment_items", "cash_settlements", "liquidation_revisions", "liquidation_items", "liquidations", "vouchers", "budget_requests", "replenishments", "cash_counts"]);
  await admin.from("fund_counters").update({ last_no: 0 }).neq("fund_id", ANY_ID);
}

// Fills the budget request form up to the last look before sending.
export async function fillBudgetRequest(page: Page, amount: string, purpose: string) {
  await page.goto("/requests/new?mode=form");
  await page.getByLabel("How much?").fill(amount);
  await page.getByLabel("What is it for?").fill(purpose);
  const funds = page.getByRole("group", { name: "Which fund?" });
  const change = page.getByRole("button", { name: "Change" });
  if (await change.isVisible()) {
    await change.click();
    await page.getByRole("dialog").getByRole("button", { name: /^Main Petty Cash/ }).click();
  } else if (await funds.isVisible()) await funds.getByRole("button", { name: /^Main Petty Cash/ }).click();
}

export async function sendBudgetRequest(page: Page) {
  await page.getByRole("button", { name: "Review request" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Send request" }).click();
}

/** Settings > Users: one line per person; opens it so its buttons can be used. */
export async function openPerson(page: Page, text: string | RegExp) {
  const person = page.locator("main li", { hasText: text }).filter({ has: page.locator("details") }).first();
  const details = person.locator("details").first();
  if (!(await details.evaluate((element) => (element as HTMLDetailsElement).open))) await details.locator("summary").first().click();
  await expect(details).toHaveAttribute("open", "");
  return person;
}
