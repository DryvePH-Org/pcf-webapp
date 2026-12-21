import { safeDbMessage } from "@/lib/db-error";
import { queueNotification } from "@/lib/notifications/deliver";
import { notifyOverdrawRequested } from "@/lib/notifications/overdraw";
import type { createClient } from "@/lib/supabase/server";

type DbError = { message: string; code?: string; hint?: string | null };

// When a release or a reimbursement is bigger than the fund's cash, the database stops it with the hint
// 'overdraw_needed'. Then the administrators are asked (once per change) and the custodian is told it waits.
export async function askAdminsIfShort(
  db: Awaited<ReturnType<typeof createClient>>,
  error: DbError,
  kind: "release" | "reimbursement",
  ref: string,
): Promise<string> {
  if (error.hint !== "overdraw_needed") return safeDbMessage(error);
  const { data, error: askError } = await db.rpc("request_fund_overdraw", { p_kind: kind, p_ref: ref });
  if (askError) return safeDbMessage(askError);
  const ask = data?.[0];
  if (ask?.is_new) {
    const id = ask.id;
    queueNotification("fund.overdraw_requested", () => notifyOverdrawRequested(id));
  }
  const shortBy = error.message.split(". ")[0];
  return `${shortBy}. The administrators have been asked to approve taking the fund below zero. You will be notified; then try again.`;
}
