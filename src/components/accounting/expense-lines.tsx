import { ArrowUpRight } from "lucide-react";

import { Facts, Lines, OpenLine, Pill } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { rowSource, type AccountingRow } from "@/lib/accounting";
import { formatDate } from "@/lib/dates";
import { formatPHP } from "@/lib/money";

/** The expense records: what, when, which papers and how much; one tap shows everything else. */
export function ExpenseLines({ rows, w }: { rows: AccountingRow[]; w: Messages["accounting"] }) {
  return (
    <Lines>
      {rows.map((row) => (
        <OpenLine
          key={`${row.book_id}:${row.sheet_id}:${row.source_row}`}
          face={row.workbook_name}
          title={row.particulars}
          note={
            <>
              {row.expense_date ? formatDate(row.expense_date) : <b className="font-semibold text-wait">{w.dateMissing}</b>}
              {` · ${row.voucher || w.noVoucher} · `}
              {row.receipt_number ? w.receiptNo(row.receipt_number) : <b className="font-semibold text-wait">{w.noReceipt}</b>}
              {row.supplier ? ` · ${row.supplier}` : ""}
            </>
          }
          amount={formatPHP(row.amount)}
          pill={<Pill tone={row.category ? "none" : "wait"}>{row.category || w.unclassified}</Pill>}
        >
          <Facts
            facts={[
              [w.field.person, row.person || w.notRecorded],
              [w.field.supplier, row.supplier || w.notRecorded],
              [w.field.receipt, row.receipt_number || w.notRecorded],
              [w.field.tin, row.tin || w.notRecorded],
              [w.field.plate, row.plate || "—"],
              [w.field.company, row.company || "—"],
              [w.field.custodian, row.custodian_name ?? w.noCustodian],
              [w.field.source, `${row.workbook_name} · ${row.sheet_name} ${row.source_row}`],
              ...(row.address ? [[w.field.address, row.address] as [string, string]] : []),
            ]}
          />
          <Button variant="outline" className="h-11" nativeButton={false} render={<a href={rowSource(row)} target="_blank" rel="noreferrer" />}>
            {row.liquidation_id ? w.openLiquidation : w.openRow}
            <ArrowUpRight />
          </Button>
        </OpenLine>
      ))}
    </Lines>
  );
}
