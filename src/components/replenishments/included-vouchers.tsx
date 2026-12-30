import Link from "@/components/shared/link";

import { MoneyText } from "@/components/shared/money-text";
import type { ReplenishmentVoucherRow } from "@/components/replenishments/types";
import { en } from "@/i18n/en";
import type { Messages } from "@/i18n";
import { formatDate } from "@/lib/dates";
import { purposeToShow, sumMoney } from "@/lib/replenishment-lines";
import { cn } from "@/lib/utils";

// Every voucher with what it paid for. The layout follows the width of the card, not of the screen: a table where the
// columns fit, a stacked list where they do not. Nothing scrolls sideways and no text is cut.
type Words = Messages["replenishments"]["table"];

export function IncludedVouchers({ vouchers, total, w = en.replenishments.table }: { vouchers: ReplenishmentVoucherRow[]; total: string; w?: Words }) {
  const advances = sumMoney(vouchers.map((voucher) => voucher.advance_amount));
  return (
    <div className="@container">
      <table className="hidden w-full table-fixed text-sm @min-[52rem]:table">
        <colgroup>
          <col className="w-28" />
          <col className="w-[21%]" />
          <col />
          <col className="w-[19%]" />
          <col className="w-28" />
          <col className="w-28" />
        </colgroup>
        <thead>
          <tr className="border-b text-left [&>th]:px-2 [&>th]:pb-2 [&>th]:font-medium">
            <th scope="col">{w.voucher}</th>
            <th scope="col">{w.payee}</th>
            <th scope="col">{w.particulars}</th>
            <th scope="col">{w.category}</th>
            <th scope="col" className="text-right">{w.advance}</th>
            <th scope="col" className="text-right">{w.actual}</th>
          </tr>
        </thead>
        {vouchers.map((voucher) => {
          const purpose = purposeToShow(voucher.particulars, voucher.lines);
          const several = voucher.lines.length > 1;
          const span = Math.max(1, voucher.lines.length);
          return (
            <tbody key={voucher.id} className="border-b align-top transition-colors hover:bg-muted/50">
              {voucher.lines.map((line, index) => (
                <tr key={index} className={cn("[&>td]:px-2", several ? "[&>td]:py-1.5 [&:first-child>td]:pt-3 [&:last-child>td]:pb-3" : "[&>td]:py-3")}>
                  {index === 0 ? (
                    <>
                      <td rowSpan={span} className="pb-3!">
                        <Link href={`/vouchers/${voucher.id}`} className="font-medium whitespace-nowrap hover:underline">{voucher.pcv_number}</Link>
                        <p className="text-xs whitespace-nowrap text-muted-foreground">{formatDate(voucher.voucher_date)}</p>
                        <Receipt voucher={voucher} w={w} />
                      </td>
                      <td rowSpan={span} className="pb-3! [overflow-wrap:anywhere]">
                        <p>{voucher.payee}</p>
                        {purpose ? <p className="mt-0.5 text-xs text-muted-foreground">{w.for} {purpose}</p> : null}
                      </td>
                    </>
                  ) : null}
                  <td>
                    <LineText line={line} amount={several} />
                  </td>
                  <td className="text-muted-foreground [overflow-wrap:anywhere]">{line.category_name}</td>
                  {index === 0 ? (
                    <>
                      <td rowSpan={span} className="text-right text-muted-foreground"><MoneyText value={voucher.advance_amount} /></td>
                      <td rowSpan={span} className="text-right font-medium"><MoneyText value={voucher.amount} /></td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          );
        })}
        <tfoot>
          <tr className="font-semibold [&>*]:px-2 [&>*]:pt-3">
            <th scope="row" colSpan={4} className="text-left font-semibold">{w.total}</th>
            <td className="text-right text-muted-foreground"><MoneyText value={advances} /></td>
            <td className="text-right"><MoneyText value={total} /></td>
          </tr>
        </tfoot>
      </table>

      <div className="@min-[52rem]:hidden">
        <ul className="divide-y border-y">
          {vouchers.map((voucher) => {
            const purpose = purposeToShow(voucher.particulars, voucher.lines);
            const several = voucher.lines.length > 1;
            return (
              <li key={voucher.id} className="space-y-2 py-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/vouchers/${voucher.id}`} className="font-medium hover:underline">{voucher.pcv_number}</Link>
                    <p className="text-muted-foreground [overflow-wrap:anywhere]">{voucher.payee} · {formatDate(voucher.voucher_date)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <MoneyText value={voucher.amount} className="font-semibold" />
                    {Number(voucher.advance_amount) !== Number(voucher.amount) ? (
                      <p className="text-xs text-muted-foreground">{w.advance} <MoneyText value={voucher.advance_amount} /></p>
                    ) : null}
                  </div>
                </div>
                <ul className="space-y-1.5 border-l-2 pl-3">
                  {voucher.lines.map((line, index) => (
                    <li key={index}>
                      <LineText line={line} amount={several} />
                      <p className="text-xs text-muted-foreground">{line.category_name}</p>
                    </li>
                  ))}
                </ul>
                {purpose ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{w.for} {purpose}</p> : null}
                <Receipt voucher={voucher} w={w} />
              </li>
            );
          })}
        </ul>
        <p className="flex justify-between gap-3 pt-3 text-sm font-semibold">
          <span>{w.total}</span>
          <MoneyText value={total} />
        </p>
      </div>
    </div>
  );
}

// The amount of a line shows only when the voucher has several; with one line it is the voucher's own amount.
function LineText({ line, amount }: { line: ReplenishmentVoucherRow["lines"][number]; amount: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <p className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {line.particulars.trim() || "—"}
        {line.plate ? <span className="text-muted-foreground"> · <span className="whitespace-nowrap">{line.plate}</span></span> : null}
      </p>
      {amount ? <MoneyText value={line.amount} className="shrink-0 text-muted-foreground" /> : null}
    </div>
  );
}

function Receipt({ voucher, w }: { voucher: ReplenishmentVoucherRow; w: Words }) {
  if (voucher.liquidation_id)
    return (
      <Link className="tap-link text-xs underline" href={`/liquidations/${voucher.liquidation_id}`} aria-label={w.receiptsOf(voucher.pcv_number)}>
        {w.receipts}
      </Link>
    );
  if (!voucher.receipt_url)
    return <p className="text-xs text-muted-foreground" title={voucher.no_receipt_reason ?? undefined}>{w.noReceipt}</p>;
  return (
    <Link href={`/vouchers/${voucher.id}`} className="mt-1 inline-block" aria-label={w.receiptOf(voucher.pcv_number)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={voucher.receipt_url} alt={`Receipt for ${voucher.pcv_number}`} className="h-10 w-10 rounded border object-cover" loading="lazy" />
    </Link>
  );
}
