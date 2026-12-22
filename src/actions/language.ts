"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { readLang } from "@/i18n";
import { getMessages } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { WorkflowDatabase } from "@/lib/workflow";

// A person picks their own language; it follows them to every device.
export async function saveMyLanguage(language: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).account;
  if (!user) return { ok: false, error: m.signInFirst };
  const lang = readLang(language);
  if (!lang) return { ok: false, error: m.chooseLang };
  if (!(await withinLimit(`language:save:${user.id}`, 20, 60))) return { ok: false, error: m.tooMany };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_my_language", { p_language: lang });
  if (error) return { ok: false, error: safeDbMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

// The admin's default for everyone who has not picked their own.
export async function saveDefaultLanguage(language: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  const m = (await getMessages()).account;
  if (!user) return { ok: false, error: m.signInFirst };
  if (user.role !== "admin") return { ok: false, error: m.onlyAdmin };
  const lang = readLang(language);
  if (!lang) return { ok: false, error: m.chooseLang };
  if (!(await withinLimit(`language:default:${user.id}`, 20, 60))) return { ok: false, error: m.tooMany };
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { error } = await db.rpc("set_default_language", { p_language: lang });
  if (error) return { ok: false, error: safeDbMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}
