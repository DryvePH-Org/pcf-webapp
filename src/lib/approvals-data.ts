import "server-only";

import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { loadAdvances } from "@/lib/advances-data";
import { approvalKind } from "@/lib/approvals";
import { canPerform, type Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

const head = { count: "exact", head: true } as const;

/** How many decisions wait for this person: the number on Home, in the menu and on top of the Approvals page. */
export const countApprovals = cache(async (role: Role): Promise<number> => {
  if (!canPerform(role, "voucher.approve")) return 0;
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  const [book, replenishments, overdraws] = await Promise.all([
    loadAdvances(),
    db.from("replenishments").select("id", head).eq("status", "accounting_approved"),
    role === "admin" ? (await createClient()).from("overdraw_approvals").select("id", head).eq("status", "pending") : { count: 0, error: null },
  ]);
  const error = replenishments.error ?? overdraws.error;
  if (error) throw new Error(error.message);
  return book.rows.filter((row) => approvalKind(row)).length + (replenishments.count ?? 0) + (overdraws.count ?? 0);
});
