import type { SupabaseClient } from "@supabase/supabase-js";

import { auditOwner, type AuditNames, type AuditRow } from "@/lib/audit";
import type { WorkflowDatabase } from "@/lib/workflow";

/** The names behind the ids of these rows: people, funds, and the number of each voucher, liquidation, request and replenishment. */
export async function loadAuditNames(db: SupabaseClient<WorkflowDatabase>, rows: AuditRow[]): Promise<AuditNames & { everyone: { id: string; full_name: string }[] }> {
  const owners = rows.map(auditOwner);
  const ids = (type: string) => [...new Set(owners.filter((owner) => owner.type === type).map((owner) => owner.id))];
  const none = Promise.resolve({ data: [] as { id: string; pcv_number?: string | null; request_no?: string | null }[], error: null });
  const [vouchers, liquidations, requests, replenishments] = ["vouchers", "liquidations", "budget_requests", "replenishments"].map(ids);
  const [people, funds, ...records] = await Promise.all([
    db.from("profiles").select("id, full_name").order("full_name"),
    db.from("funds").select("id, name"),
    vouchers.length ? db.from("vouchers").select("id, pcv_number").in("id", vouchers) : none,
    liquidations.length ? db.from("liquidations").select("id, pcv_number").in("id", liquidations) : none,
    requests.length ? db.from("budget_requests").select("id, request_no:purpose").in("id", requests) : none,
    replenishments.length ? db.from("replenishments").select("id, request_no").in("id", replenishments) : none,
  ]);
  for (const result of [people, funds, ...records]) if (result.error) throw new Error(result.error.message);
  const numbers = records.flatMap((result) => (result.data ?? []) as { id: string; pcv_number?: string | null; request_no?: string | null }[]);
  return {
    everyone: people.data ?? [],
    people: new Map((people.data ?? []).map((person) => [person.id, person.full_name])),
    funds: new Map((funds.data ?? []).map((fund) => [fund.id, fund.name])),
    records: new Map(numbers.flatMap((record) => { const number = record.pcv_number ?? record.request_no; return number ? [[record.id, number] as const] : []; })),
  };
}
