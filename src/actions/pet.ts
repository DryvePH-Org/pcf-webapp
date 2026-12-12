"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { petSchema, petToSave, readPet, type PetSettings } from "@/lib/pet";
import { withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { WorkflowDatabase } from "@/lib/workflow";

// A person saves their own pet: its name, colors, moves, how much it talks, or off.
export async function saveMyPet(input: PetSettings): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const checked = petSchema.safeParse(input);
  if (!checked.success) return { ok: false, error: checked.error.issues[0]?.message ?? "Check the settings." };
  // only what differs from Chewy is kept
  const toSave = petToSave(readPet(checked.data));
  if (!(await withinLimit(`pet:save:${user.id}`, 30, 60))) return { ok: false, error: "Too many changes at once. Wait a minute." };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_my_pet", { p_pet: toSave });
  if (error) return { ok: false, error: safeDbMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
