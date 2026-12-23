"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getMessages } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { quickRead, type QuickRead } from "@/lib/quick-read";
import { liftPause, noteReadFailed, noteReadWorked, readingPaused } from "@/lib/reader-health";
import { RateLimitedError, ReceiptUnreadableError } from "@/lib/receipt-extraction";
import { readerKeys, readWithKeys } from "@/lib/receipt-reads";
import { withinLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { WorkflowDatabase } from "@/lib/workflow";

export type QuickReadResult =
  | { ok: true; read: QuickRead }
  // the reader asked us to wait; the browser waits this long and asks again
  | { ok: false; kind: "limit"; seconds: number }
  // reading is paused after repeated failures, at its daily limit, or not set up: the requester types it
  | { ok: false; kind: "paused" }
  // this one photo could not be read
  | { ok: false; kind: "unreadable" }
  | { ok: false; kind: "denied"; error: string };

const readInput = z.object({ liquidationId: z.uuid(), itemId: z.uuid(), path: z.string().max(300), retry: z.boolean().default(false) });
// Longer than this is the daily limit, not the per-minute one: nobody should watch that count down.
const LONGEST_WAIT_SECONDS = 120;
const model = () => process.env.GROQ_RECEIPT_MODEL || "qwen/qwen3.8-27b";

// Reads one receipt photo while the requester is still filling in Quick Liquidation. The result is kept in
// receipt_reads, so the photo is not read again when the liquidation is submitted, and the custodian's review starts
// from it as before. Only what the requester fills in comes back here (what was bought, amount, date, plate); the
// supplier, TIN and receipt number stay for the custodian.
export async function readQuickReceipt(input: z.input<typeof readInput>): Promise<QuickReadResult> {
  const m = (await getMessages()).quick;
  const user = await getCurrentUser();
  const parsed = readInput.safeParse(input);
  if (!user || !parsed.success) return { ok: false, kind: "denied", error: m.readDenied };
  const { liquidationId, itemId, path, retry } = parsed.data;
  // only a photo uploaded for this line of this liquidation, and only by someone who may edit it
  const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`^${escaped(liquidationId)}/${escaped(itemId)}/[^/]+\\.(jpe?g|png|webp)$`, "i").test(path)) return { ok: false, kind: "unreadable" };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const access = await db.rpc("can_edit_liquidation", { p_id: liquidationId });
  if (access.error || !access.data) return { ok: false, kind: "denied", error: m.readDenied };

  const admin = createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>;
  // already read (the page reloaded, or the same photo was sent again): no second read
  const earlier = await admin.from("receipt_reads").select("status,result").eq("receipt_path", path).maybeSingle();
  if (earlier.data?.status === "done" && earlier.data.result) return { ok: true, read: quickRead(earlier.data.result) };

  if (!readerKeys().length) return { ok: false, kind: "paused" };
  if (retry) await liftPause();
  else if (await readingPaused()) return { ok: false, kind: "paused" };
  if (!(await withinLimit(`quick-read:${user.id}`, 40, 60))) return { ok: false, kind: "denied", error: m.readTooFast };

  const { data: liquidation } = await db.from("liquidations").select("fund_id").eq("id", liquidationId).maybeSingle();
  if (!liquidation) return { ok: false, kind: "denied", error: m.readDenied };
  const download = await admin.storage.from("liquidation-receipts").download(path);
  if (download.error || !download.data) return { ok: false, kind: "unreadable" };
  try {
    const tags = await admin.rpc("receipt_read_tags", { p_fund: liquidation.fund_id });
    const result = await readWithKeys(download.data, tags.data ?? []);
    await admin.from("receipt_reads").upsert(
      { liquidation_id: liquidationId, item_id: itemId, fund_id: liquidation.fund_id, receipt_path: path, status: "done", attempts: 1, result, read_at: new Date().toISOString(), model: model(), error: null },
      { onConflict: "receipt_path" },
    );
    await noteReadWorked();
    return { ok: true, read: quickRead(result) };
  } catch (problem) {
    if (problem instanceof RateLimitedError) return problem.seconds > LONGEST_WAIT_SECONDS ? { ok: false, kind: "paused" } : { ok: false, kind: "limit", seconds: problem.seconds };
    if (problem instanceof ReceiptUnreadableError) return { ok: false, kind: "unreadable" };
    await noteReadFailed(problem);
    return { ok: false, kind: (await readingPaused()) ? "paused" : "unreadable" };
  }
}

// Quick or Normal for this draft; the pick is remembered for next time.
export async function setEntryMode(liquidationId: string, mode: "quick" | "normal"): Promise<ActionResult> {
  const m = (await getMessages()).quick;
  const user = await getCurrentUser();
  if (!user || !z.uuid().safeParse(liquidationId).success || (mode !== "quick" && mode !== "normal")) return { ok: false, error: m.readDenied };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_liquidation_entry_mode", { p_id: liquidationId, p_mode: mode });
  if (error) return { ok: false, error: safeDbMessage(error) };
  revalidatePath(`/liquidations/${liquidationId}`);
  return { ok: true };
}
