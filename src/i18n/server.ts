import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";
import { messagesFor, readLang, type Lang } from "@/i18n";

// The app-wide default an admin chose (English unless changed). Read once per request.
export const getDefaultLang = cache(async (): Promise<Lang> => {
  const supabase = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const { data } = await supabase.from("app_settings").select("default_language").maybeSingle();
  return readLang(data?.default_language) ?? "en";
});

// The signed-in person's own language, else the default.
export const getLang = cache(async (): Promise<Lang> => {
  const user = await getCurrentUser();
  return user?.language ?? (await getDefaultLang());
});

export async function getMessages() {
  return messagesFor(await getLang());
}
