import { Table2 } from "lucide-react";

import { GlanceCard, Lines } from "@/components/shared/glance";
import { getMessages } from "@/i18n/server";
import { getSheetReaderUser, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isBookOpen } from "@/lib/sheets/open-books";
import { sheetsAdmin } from "@/lib/sheets/database";
import { WorkbookAssignment } from "@/components/sheets/assignment-form";
export async function WorkbookAssignments() {
  await requireUser("/accounting/workbooks");
  const canReadNow = Boolean(await getSheetReaderUser());
  const db = await createClient();
  const [books, custodians, funds, assignments] = await Promise.all([
    sheetsAdmin().from("sheet_workbooks").select("*").order("name"),
    db
      .from("profiles")
      .select("id,full_name")
      .or("role.eq.custodian,also_custodian.is.true")
      .eq("is_active", true)
      .order("full_name"),
    db.from("funds").select("id,name").eq("is_active", true).order("name"),
    db.from("fund_custodians").select("fund_id,custodian_id"),
  ]);
  for (const result of [books, custodians, funds, assignments])
    if (result.error) throw new Error("Could not load workbook assignments.");
  const w = (await getMessages()).sheets.assign;
  // the ones in use first, the ones the app does not use yet last
  const rows = [...(books.data ?? [])].sort((a, b) => Number(isBookOpen(b.id)) - Number(isBookOpen(a.id)) || Number(b.enabled) - Number(a.enabled));
  return (
    <GlanceCard icon={Table2} title={w.books} hint={w.booksHint} value={w.on(rows.filter((book) => isBookOpen(book.id) && book.enabled).length, rows.length)} unit={w.onUnit} width="all">
      <Lines>
        {rows.map((book) => (
          <WorkbookAssignment
            key={`${book.id}:${book.config_version}`}
            book={book}
            custodians={custodians.data ?? []}
            funds={funds.data ?? []}
            assignments={assignments.data ?? []}
            canReadNow={canReadNow}
          />
        ))}
      </Lines>
    </GlanceCard>
  );
}
