import { ArrowLeft, Landmark } from "lucide-react";
import Link from "@/components/shared/link";

import { PageHeader } from "@/components/layout/page-header";
import { topButtons } from "@/components/shared/glance";
import { WorkbookAssignments } from "@/components/sheets/workbook-assignments";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";

export default async function AccountingWorkbooksPage() {
  await requireUser("/accounting/workbooks");
  const messages = await getMessages();
  const w = messages.accounting;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Link href="/accounting" className="tap-link inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline">
            <ArrowLeft className="size-4" aria-hidden />
            {w.back}
          </Link>
          <div className={topButtons}><Button variant="outline" nativeButton={false} render={<Link href="/funds" />}><Landmark />{messages.sheets.assign.fundAssignments}</Button></div>
        </div>
        <PageHeader title={w.assignments} description={messages.sheets.assign.description} />
      </div>
      <WorkbookAssignments />
    </div>
  );
}
