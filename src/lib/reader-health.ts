import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { notify, recipientsByRole } from "@/lib/notifications/deliver";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";

// The fail-safe for receipt reading. When the reading service fails several times in a row (it is down, or answers
// with errors), reading pauses for everyone for a few minutes: Quick Liquidation tells the requester to type the
// amounts, and the background queue waits. A limit ("slow down") is not a failure and never counts. Administrators
// hear about it once an hour at most. Nothing here can stop a liquidation from being filed.

export const PAUSE_AFTER_FAILURES = 3;
export const PAUSE_MINUTES = 5;
const ALERT_EVERY_MINUTES = 60;

const db = () => createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;

export type HealthRow = { failures: number; down_until: string | null; alerted_at: string | null };

// What a failure does to the switch (kept apart so it can be tested without a database).
export function afterReadFailure(row: HealthRow, now: Date): { failures: number; downUntil: string | null; alert: boolean } {
  const failures = row.failures + 1;
  if (failures < PAUSE_AFTER_FAILURES) return { failures, downUntil: row.down_until, alert: false };
  const downUntil = new Date(now.getTime() + PAUSE_MINUTES * 60_000).toISOString();
  const alert = !row.alerted_at || now.getTime() - new Date(row.alerted_at).getTime() >= ALERT_EVERY_MINUTES * 60_000;
  return { failures, downUntil, alert };
}

export function pausedAt(row: Pick<HealthRow, "down_until"> | null, now: Date): boolean {
  return Boolean(row?.down_until && new Date(row.down_until).getTime() > now.getTime());
}

async function healthRow(): Promise<HealthRow | null> {
  const { data } = await db().from("reader_health").select("failures,down_until,alerted_at").maybeSingle();
  return data ?? null;
}

// True while reading is paused. If the switch cannot be read, reading goes on as before.
export async function readingPaused(now = new Date()): Promise<boolean> {
  try {
    return pausedAt(await healthRow(), now);
  } catch {
    return false;
  }
}

export async function noteReadWorked() {
  try {
    await db().from("reader_health").update({ failures: 0, down_until: null, updated_at: new Date().toISOString() }).eq("id", true);
  } catch {
    // the switch is a convenience; a read that worked is still kept
  }
}

export async function noteReadFailed(problem: unknown, now = new Date()) {
  try {
    const row = await healthRow();
    if (!row) return;
    const next = afterReadFailure(row, now);
    const error = (problem instanceof Error ? problem.message : "The receipt could not be read").slice(0, 300);
    await db()
      .from("reader_health")
      .update({ failures: next.failures, down_until: next.downUntil, last_error: error, updated_at: now.toISOString(), ...(next.alert ? { alerted_at: now.toISOString() } : {}) })
      .eq("id", true);
    if (next.alert) await alertAdmins(error);
  } catch (error) {
    console.error("reader health update failed", error instanceof Error ? error.message : "unknown error");
  }
}

// "Try again": the requester asks to read now, so the pause is lifted; one more failure puts it back.
export async function liftPause() {
  try {
    await db().from("reader_health").update({ down_until: null, failures: PAUSE_AFTER_FAILURES - 1, updated_at: new Date().toISOString() }).eq("id", true);
  } catch {
    // reading is tried anyway
  }
}

async function alertAdmins(error: string) {
  await notify({
    event: "reader.down",
    recipients: await recipientsByRole(["admin"]),
    subject: "Receipt reading is paused",
    content: () => ({
      tone: "alert",
      heading: "Receipt reading is paused",
      paragraphs: [
        `Receipt photos could not be read ${PAUSE_AFTER_FAILURES} times in a row, so reading is paused for ${PAUSE_MINUTES} minutes and tried again after.`,
        "Requesters can still file: they type the amounts themselves. Custodians review as usual.",
        `Last error: ${error}`,
      ],
    }),
  });
}
