"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getMessages } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { WorkflowDatabase } from "@/lib/workflow";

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
