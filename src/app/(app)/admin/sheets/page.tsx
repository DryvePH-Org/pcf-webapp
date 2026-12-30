import { ChartColumn } from "lucide-react";
import Link from "@/components/shared/link";

import { PageHeader } from "@/components/layout/page-header";
import { topButtons } from "@/components/shared/glance";
import { WorkbookAssignments } from "@/components/sheets/workbook-assignments";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";

export default async function SheetsAssignmentsPage() {
  await requireUser("/admin/sheets");
  const w = (await getMessages()).sheets.assign;
  return (
    <div className="space-y-5">
      <PageHeader
        title={w.title}
        description={w.description}
        actions={<div className={topButtons}><Button variant="outline" nativeButton={false} render={<Link href="/accounting" />}><ChartColumn />{w.toAccounting}</Button></div>}
      />
      <WorkbookAssignments />
    </div>
  );
}
