"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/auth";
import { safeDbMessage } from "@/lib/db-error";
import { queueNotification } from "@/lib/notifications/deliver";
import { notifyOverdrawDecided } from "@/lib/notifications/overdraw";
import { withinLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

function refresh() {
  revalidatePath("/approvals");
  revalidatePath("/dashboard");
  revalidatePath("/vouchers", "layout");
  revalidatePath("/liquidations", "layout");
}

const decideSchema = z.object({
  id: z.uuid(),
  approve: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

// An administrator lets a payment take the fund below zero, or declines it.
export async function decideFundOverdraw(input: z.input<typeof decideSchema>): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return { ok: false, error: "Only an administrator can approve going below zero." };
  const parsed = decideSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the request and the reason." };
  if (!(await withinLimit(`overdraw:decide:${user.id}`, 60, 60))) return { ok: false, error: "Too many decisions at once. Wait a minute and try again." };
  const db = await createClient();
  const { error } = await db.rpc("decide_fund_overdraw", {
    p_id: parsed.data.id,
    p_approve: parsed.data.approve,
    p_note: parsed.data.note || undefined,
  });
  if (error) return { ok: false, error: safeDbMessage(error) };
  queueNotification("fund.overdraw_decided", () => notifyOverdrawDecided(parsed.data.id));
  refresh();
  return { ok: true };
}
