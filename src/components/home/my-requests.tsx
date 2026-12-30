import { HandCoins } from "lucide-react";

import { LiquidationStatusPill, RequestStatusPill } from "@/components/shared/flow-status-pills";
import { CashLine, GlanceCard, Lines, Nothing, type GlanceWidth } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { formatPHPBig } from "@/lib/money";
import { shortRef } from "@/lib/refs";
import { createClient } from "@/lib/supabase/server";

const SHOWN = 6;

// This person's own open requests and liquidations. For anyone but a requester it shows only when there are some.
export async function MyRequests({ user, always, width = "all", h, words }: { user: { id: string; full_name: string; role: string }; always: boolean; width?: GlanceWidth; h: Messages["home"]; words: Messages["dashboard"] }) {
  const db = await createClient();
  const [liquidations, requests] = await Promise.all([
    db.from("liquidations").select("id, pcv_number, status, total_spent, amount_received").eq("owner_id", user.id).in("status", ["flagged", "draft", "submitted"]).order("updated_at", { ascending: false }).limit(SHOWN),
    db.from("budget_requests").select("id, request_no, status, amount, purpose").eq("requester_id", user.id).in("status", ["submitted", "awaiting_approver", "approved"]).order("created_at", { ascending: false }).limit(SHOWN),
  ]);
  const failed = Boolean(liquidations.error || requests.error);
  // Corrections first: those are blocked until the person acts.
  const mine = [...(liquidations.data ?? [])].sort((a, b) => Number(b.status === "flagged") - Number(a.status === "flagged"));
  const asked = requests.data ?? [];
  if (!always && !failed && mine.length + asked.length === 0) return null;

  return (
    <GlanceCard icon={HandCoins} title={h.mine} hint={h.mineHint} width={width} link={{ href: user.role === "requester" ? "/advances" : "/advances?mine=1", label: h.allMine }}>
      {failed ? <p role="alert" className="rounded-2xl bg-late-soft px-4 py-3 text-sm font-medium text-late">{words.attentionError}</p> : null}
      {mine.length + asked.length ? (
        <Lines>
          {mine.map((row) => (
            <CashLine
              key={row.id}
              href={`/liquidations/${row.id}`}
              face={user.full_name}
              title={row.status === "flagged" ? words.fixLiquidation(row.pcv_number) : row.status === "draft" ? words.finishLiquidation(row.pcv_number) : words.liquidationRef(row.pcv_number)}
              note={h.spent(formatPHPBig(Number(row.total_spent)))}
              amount={formatPHPBig(Number(row.amount_received))}
              pill={<LiquidationStatusPill status={row.status} />}
            />
          ))}
          {asked.map((row) => (
            <CashLine key={row.id} href={`/requests/${row.id}`} face={user.full_name} title={row.purpose} note={shortRef(row.request_no)} amount={formatPHPBig(Number(row.amount))} pill={<RequestStatusPill status={row.status} />} />
          ))}
        </Lines>
      ) : failed ? null : (
        <Nothing>{h.noneMine}</Nothing>
      )}
    </GlanceCard>
  );
}
