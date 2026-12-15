"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { WorkflowDatabase } from "@/lib/workflow";

// An accounting person who is also a custodian switches the role they work in. Every page and every database check
// then follows that role, until they switch back.
export async function switchWorkingRole(): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in first." };
  if (!user.otherRole) return { ok: false, error: "You have one role only." };
  if (!(await withinLimit(`role:switch:${user.id}`, 30, 60))) return { ok: false, error: "Too many switches at once. Wait a minute." };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_working_role", { p_custodian: user.otherRole === "custodian" });
  if (error) return { ok: false, error: safeDbMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
