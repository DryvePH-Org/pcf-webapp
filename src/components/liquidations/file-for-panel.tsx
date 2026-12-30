import { Images } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { CreateLiquidationButton } from "@/components/liquidations/create-liquidation-button";
import { GlanceCard } from "@/components/shared/glance";
import { getMessages } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

/** Whether this person may send the receipts for the one who has the cash, and that person's name. */
export async function loadFiling(voucherId: string, userId: string): Promise<{ name: string } | null> {
  const db = await createClient();
  const { data, error } = await db.rpc("liquidation_context", { p_voucher_id: voucherId });
  if (error) throw new Error(error.message);
  const context = data[0];
  if (!context || context.liquidation_id || !context.released_at || context.owner_id === userId || ["void", "closed"].includes(context.voucher_status)) return null;
  const filing = await (db as unknown as SupabaseClient<WorkflowDatabase>).rpc("can_file_liquidation_for", { p_voucher: voucherId });
  if (filing.error) throw new Error(filing.error.message);
  return filing.data === true ? { name: context.employee_name } : null;
}

/** A custodian of the fund (or an administrator) can send the receipts for someone who cannot use the website. */
export async function FileForPanel({ voucherId, filing }: { voucherId: string; filing: { name: string } | null }) {
  if (!filing) return null;
  const m = (await getMessages()).liquidation.panel;
  return (
    <GlanceCard icon={Images} title={m.title} hint={m.notFiled} width="all">
      <p className="max-w-[75ch] text-[15px] leading-snug">{m.fileForHint(filing.name.split(/\s+/)[0])}</p>
      <div>
        <CreateLiquidationButton lastMode={(await getCurrentUser())?.liquidationMode ?? null} voucherId={voucherId} forName={filing.name} />
      </div>
    </GlanceCard>
  );
}
