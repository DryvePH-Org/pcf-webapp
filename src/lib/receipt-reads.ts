import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

import { RateLimitedError, ReceiptUnreadableError, extractPhilippineReceipt } from "@/lib/receipt-extraction";
import { noteReadFailed, noteReadWorked, readingPaused } from "@/lib/reader-health";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";

// The background reader: photos queued when a liquidation is submitted (see phase 72) are read one at a time, with a
// pause between them so a busy day never bursts the reading service's per-minute limit. When the first key is at its
// limit the second key (GROQ_API_KEY_2) is used; when both are, the photo waits and is tried again later. Nothing
// here can fail a submission: a photo that cannot be read is typed by the custodian, as before.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const db = () => createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;
const MAX_ATTEMPTS = 3;
// a read that failed for another reason (the service was down, a timeout) waits this long before the next try
const RETRY_MINUTES = 5;

export const readGapSeconds = () => {
  const value = Number(process.env.RECEIPT_READ_GAP_SECONDS);
  return Number.isFinite(value) && value >= 0 ? value : 31;
};

export function readerKeys(env: Record<string, string | undefined> = process.env): string[] {
  return [env.GROQ_API_KEY, env.GROQ_API_KEY_2].filter((key): key is string => Boolean(key));
}

// What happens to a photo after a read that did not work.
export function afterFailure(attempts: number, error: unknown, now: Date): { status: "pending" | "failed"; notBefore: Date; error: string; attempts: number } {
  if (error instanceof RateLimitedError) {
    // a limit is not the photo's fault: it does not use up one of its tries
    return { status: "pending", notBefore: new Date(now.getTime() + Math.max(error.seconds, 10) * 1000), error: "Waiting for the reading limit", attempts: Math.max(0, attempts - 1) };
  }
  const message = (error instanceof Error ? error.message : "The receipt could not be read").slice(0, 300);
  if (attempts >= MAX_ATTEMPTS) return { status: "failed", notBefore: now, error: message, attempts };
  return { status: "pending", notBefore: new Date(now.getTime() + RETRY_MINUTES * 60_000), error: message, attempts };
}

// Tries every key, whatever the first one's problem is (a limit, an error, a key that stopped working), and once more
// after a short pause when the service only had a hiccup. No new try starts after 45 seconds, so an answer always
// comes back before the connection itself would be cut (100 seconds).
export async function readWithKeys(picture: Blob, tags: string[], pauseMs = 3000) {
  const keys = readerKeys();
  if (!keys.length) throw new Error("Receipt reading is not configured.");
  const began = Date.now();
  let limited: RateLimitedError | null = null;
  let broken: unknown = null;
  for (let round = 0; round < 2; round++) {
    limited = null;
    for (const key of keys) {
      if (Date.now() - began > 45_000) break;
      try {
        return await extractPhilippineReceipt(picture, tags, { key, waitOnLimit: false });
      } catch (error) {
        // the service works; it is this photo
        if (error instanceof ReceiptUnreadableError) throw error;
        if (error instanceof RateLimitedError) limited = limited && limited.seconds < error.seconds ? limited : error;
        else broken = error;
      }
    }
    // a key that is only at its limit will work after the wait, so that is what the caller is told
    if (limited || Date.now() - began > 20_000) break;
    if (round === 0) await sleep(pauseMs);
  }
  throw limited ?? broken ?? new RateLimitedError(30);
}

// Reads one queued photo. Returns false when nothing was waiting.
export async function readNextReceipt(now = () => new Date()): Promise<boolean> {
  const { data: claimed, error } = await db().rpc("claim_receipt_read");
  if (error) throw error;
  const job = claimed?.[0];
  if (!job) return false;
  try {
    const download = await db().storage.from("liquidation-receipts").download(job.receipt_path);
    if (download.error || !download.data) throw new Error("The photo could not be opened.");
    const tags = await db().rpc("receipt_read_tags", { p_fund: job.fund_id });
    const result = await readWithKeys(download.data, tags.data ?? []);
    await db()
      .from("receipt_reads")
      .update({ status: "done", result, read_at: now().toISOString(), model: process.env.GROQ_RECEIPT_MODEL || "qwen/qwen3.8-27b", error: null })
      .eq("id", job.id);
    await noteReadWorked();
  } catch (problem) {
    // a limit or one unreadable photo says nothing about the service being down
    if (!(problem instanceof RateLimitedError) && !(problem instanceof ReceiptUnreadableError)) await noteReadFailed(problem, now());
    const next = afterFailure(job.attempts, problem, now());
    await db()
      .from("receipt_reads")
      .update({ status: next.status, not_before: next.notBefore.toISOString(), error: next.error, attempts: next.attempts })
      .eq("id", job.id);
  }
  return true;
}

// One reader per server. Each call reads what is due, with the gap between photos, then stops; the scheduler and
// each submission call it again. Calling it while it runs does nothing.
let draining: Promise<number> | null = null;
let lastRead = 0;

export function kickReceiptReads(budgetMs = 55_000): Promise<number> {
  if (!readerKeys().length) return Promise.resolve(0);
  if (draining) return draining;
  draining = (async () => {
    const stopAt = Date.now() + budgetMs;
    let read = 0;
    try {
      while (Date.now() < stopAt) {
        const wait = lastRead + readGapSeconds() * 1000 - Date.now();
        if (wait > 0) {
          if (Date.now() + wait > stopAt) break;
          await sleep(wait);
        }
        // reading is paused after repeated failures: the photos wait, and the next tick tries again
        if (await readingPaused()) break;
        if (!(await readNextReceipt())) break;
        lastRead = Date.now();
        read++;
      }
    } catch (error) {
      console.error("receipt reading stopped", error instanceof Error ? error.message : "unknown error");
    } finally {
      draining = null;
    }
    return read;
  })();
  return draining;
}
