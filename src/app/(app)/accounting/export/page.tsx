import Link from "@/components/shared/link";
import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";

import { LedgerExportList } from "@/components/accounting/ledger-export-list";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { HowItWorks } from "@/components/shared/glance";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

export default async function LedgerExportPage() {
  const user = await requireUser("/accounting/export");
  const [supabase, messages] = await Promise.all([createClient(), getMessages()]);
  const w = messages.accounting;
  const funds = await supabase.from("funds").select("id, name").eq("is_active", true).order("created_at");
  if (funds.error) throw new Error(funds.error.message);
  const templates = await (supabase as unknown as SupabaseClient<WorkflowDatabase>).from("fund_export_templates").select("fund_id, file_name, uploaded_at");
  if (templates.error) throw new Error(templates.error.message);
  const byFund = new Map((templates.data ?? []).map((row) => [row.fund_id, row]));
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Link href="/accounting" className="tap-link inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline print:hidden">
          <ArrowLeft className="size-4" aria-hidden />
          {w.back}
        </Link>
        <PageHeader title={w.excel} description={w.ledgers.say} />
      </div>
      {funds.data.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title={w.ledgers.none} description={w.ledgers.noneSay} />
      ) : (
        <LedgerExportList
          canUpload={user.role === "admin"}
          funds={funds.data.map((fund) => ({
            id: fund.id,
            name: fund.name,
            template: byFund.has(fund.id) ? { fileName: byFund.get(fund.id)!.file_name, uploadedAt: byFund.get(fund.id)!.uploaded_at } : null,
          }))}
        />
      )}
      <HowItWorks title={w.ledgers.how}>
        <ul className="space-y-2.5">{w.ledgers.howSteps.map(([name, text]) => <li key={name}><b className="font-semibold">{name}</b> {text}</li>)}</ul>
      </HowItWorks>
    </div>
  );
}
