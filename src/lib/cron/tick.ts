import "server-only";

import { sendReplenishmentReminders } from "@/lib/telegram/approvals";
import { kickReceiptReads } from "@/lib/receipt-reads";
import { sendDailyApproverSummary } from "@/lib/telegram/summary";

// The small jobs that run about once a minute. Each one is safe to run again and does nothing when nothing is due.
// Two calls at once (the server's own timer and the backup schedule) never overlap: the second one just returns.
let running = false;

export async function runTick(now = new Date()) {
  if (running) return { skipped: "already_running" as const };
  running = true;
  const results: Record<string, unknown> = {};
  try {
    try {
      results.replenishmentReminders = await sendReplenishmentReminders(now);
    } catch (error) {
      console.error("replenishment reminders failed", error instanceof Error ? error.message : "unknown error");
      results.replenishmentReminders = "failed";
    }
    try {
      results.approverSummary = await sendDailyApproverSummary(now);
    } catch (error) {
      console.error("approver summary failed", error instanceof Error ? error.message : "unknown error");
      results.approverSummary = "failed";
    }
    try {
      const { telegramConfigured } = await import("@/lib/telegram/api");
      if (telegramConfigured()) {
        const [{ autoFileLiquidations }, { realDeps }] = await Promise.all([import("@/lib/telegram/liquidation-flow"), import("@/lib/telegram/deps")]);
        results.telegramLiquidations = await autoFileLiquidations(realDeps(), now);
      }
    } catch (error) {
      console.error("telegram auto-filing failed", error instanceof Error ? error.message : "unknown error");
      results.telegramLiquidations = "failed";
    }
    // receipts read in the background, at their own pace; the tick does not wait for them
    void kickReceiptReads();
    return results;
  } finally {
    running = false;
  }
}
