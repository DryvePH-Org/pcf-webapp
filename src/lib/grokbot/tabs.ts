import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { WorkflowDatabase } from "@/lib/workflow";
import { targetForBook, targetForSpreadsheet, type GrokbotTarget } from "./targets";

// Every replenishment opens its own tab (phase 88), so the tab a job goes to is read from grokbot_tabs. The spreadsheet, the
// bot and the column layout stay fixed in targets.ts.
const tabs = () => (createAdminClient() as unknown as SupabaseClient<WorkflowDatabase>).from("grokbot_tabs").select("sheet_id, sheet_title");

/** The tab a workbook writes in now. */
export async function currentTarget(book: string): Promise<GrokbotTarget> {
  const config = targetForBook(book);
  const { data, error } = await tabs().eq("spreadsheet_id", config.spreadsheet_id).eq("is_current", true).maybeSingle();
  if (error || !data) throw new Error("Could not read the current worksheet of this workbook.");
  return { ...config, sheet_id: data.sheet_id, sheet_title: data.sheet_title };
}

/** The tab a saved job was made for, which may be a closed one by now. */
export async function targetOfOperation(operation: { spreadsheet_id: string; sheet_id: number }): Promise<GrokbotTarget> {
  const config = targetForSpreadsheet(operation.spreadsheet_id);
  if (!config) throw new Error("Operation has no configured Grokbot destination");
  const { data, error } = await tabs().eq("spreadsheet_id", operation.spreadsheet_id).eq("sheet_id", operation.sheet_id).maybeSingle();
  if (error || !data) throw new Error("Operation has no configured Grokbot destination");
  return { ...config, sheet_id: data.sheet_id, sheet_title: data.sheet_title };
}
