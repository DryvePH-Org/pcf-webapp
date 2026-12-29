import type { ReactNode } from "react";

import type { ReplenishmentVoucherRow } from "@/components/replenishments/types";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPHP } from "@/lib/money";
import { purposeToShow, sumMoney } from "@/lib/replenishment-lines";
import { REPLENISHMENT_STATUS_LABELS } from "@/lib/replenishment-status";
import type { ReplenishmentStatus } from "@/lib/replenishment-status";

type Props = {
  requestNo: string;
  fundName: string;
  createdAt: string;
  status: ReplenishmentStatus;
  total: string;
  vouchers: ReplenishmentVoucherRow[];
  categoryTotals: { name: string; count: number; amount: string }[];
  requestedByName: string;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  handover: string;
  scope: string[];
};

const cell = "border border-neutral-500 px-1.5 py-1";
const wrap = "[overflow-wrap:anywhere]";

// The paper copy: what each voucher paid for, in a table that keeps its headings on every sheet and a voucher in one
// piece. The total comes once, after the last voucher, so no sheet looks as if it adds up to the whole request.
export function ReplenishmentPrint(p: Props) {
  const expenses = p.vouchers.reduce((count, voucher) => count + voucher.lines.length, 0);
  // goes into a CSS string, so only the characters a request number is made of
  const footer = p.requestNo.replace(/[^\w-]/g, "");
  return (
    <section className="bg-white text-[11px] leading-snug text-black">
      <style>{`@page { @bottom-left { content: "${footer}"; font: 9px sans-serif; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9px sans-serif; } }`}</style>

      <header className="flex items-end justify-between gap-4 border-b-2 border-black pb-1.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-wide uppercase">Replenishment request</p>
          <h1 className={`text-base font-bold ${wrap}`}>{p.fundName}</h1>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-bold">{p.requestNo}</p>
          <p className="text-[10px] uppercase">{REPLENISHMENT_STATUS_LABELS[p.status]}</p>
        </div>
      </header>

      <dl className="mt-2 grid grid-cols-4 gap-x-4">
        <Info label="Requested">{formatDate(p.createdAt)}</Info>
        <Info label="Vouchers">{p.vouchers.length} ({expenses} {expenses === 1 ? "expense" : "expenses"})</Info>
        <Info label="Cash handover">{p.handover}</Info>
        <Info label="Total to replenish"><span className="text-sm font-bold">{formatPHP(p.total)}</span></Info>
      </dl>

      <table className="mt-3 w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-[12%]" />
          <col className="w-[20%]" />
          <col />
          <col className="w-[17%]" />
          <col className="w-[12%]" />
          <col className="w-[12%]" />
        </colgroup>
        <thead className="table-header-group">
          <tr className="bg-neutral-200 text-left text-[10px] uppercase">
            <th className={cell}>PCV / date</th>
            <th className={cell}>Payee</th>
            <th className={cell}>Particulars</th>
            <th className={cell}>Category</th>
            <th className={`${cell} text-right`}>Advance</th>
            <th className={`${cell} text-right`}>Actual</th>
          </tr>
        </thead>
        {p.vouchers.map((voucher) => {
          const purpose = purposeToShow(voucher.particulars, voucher.lines);
          const several = voucher.lines.length > 1;
          const span = Math.max(1, voucher.lines.length);
          return (
            <tbody key={voucher.id} className="break-inside-avoid align-top">
              {voucher.lines.map((line, index) => (
                <tr key={index}>
                  {index === 0 ? (
                    <>
                      <td rowSpan={span} className={`${cell} whitespace-nowrap`}>
                        <p className="font-semibold">{voucher.pcv_number}</p>
                        <p className="text-[10px]">{formatDate(voucher.voucher_date)}</p>
                      </td>
                      <td rowSpan={span} className={`${cell} ${wrap}`}>
                        <p>{voucher.payee}</p>
                        {purpose ? <p className="text-[10px] text-neutral-700">For: {purpose}</p> : null}
                      </td>
                    </>
                  ) : null}
                  <td className={cell}>
                    <div className="flex items-start justify-between gap-2">
                      <p className={`min-w-0 whitespace-pre-wrap ${wrap}`}>{line.particulars.trim() || "—"}{line.plate ? <> · <span className="whitespace-nowrap">{line.plate}</span></> : null}</p>
                      {several ? <span className="shrink-0 tabular-nums">{formatPHP(line.amount)}</span> : null}
                    </div>
                  </td>
                  <td className={`${cell} text-[10px] ${wrap}`}>{line.category_name}</td>
                  {index === 0 ? (
                    <>
                      <td rowSpan={span} className={`${cell} text-right tabular-nums`}>{formatPHP(voucher.advance_amount)}</td>
                      <td rowSpan={span} className={`${cell} text-right font-semibold tabular-nums`}>{formatPHP(voucher.amount)}</td>
                    </>
                  ) : null}
                </tr>
              ))}
            </tbody>
          );
        })}
        <tbody className="break-inside-avoid">
          <tr className="font-bold">
            <td colSpan={4} className={`${cell} text-right uppercase`}>Total</td>
            <td className={`${cell} text-right tabular-nums`}>{formatPHP(sumMoney(p.vouchers.map((voucher) => voucher.advance_amount)))}</td>
            <td className={`${cell} text-right tabular-nums`}>{formatPHP(p.total)}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 break-inside-avoid">
        <h2 className="text-[10px] font-semibold uppercase">Totals by category</h2>
        <dl className="mt-1 columns-2 gap-6">
          {p.categoryTotals.map((category) => (
            <div key={category.name} className="flex break-inside-avoid justify-between gap-3 border-b border-neutral-400 py-0.5">
              <dt className={`min-w-0 ${wrap}`}>{category.name} ({category.count})</dt>
              <dd className="shrink-0 tabular-nums">{formatPHP(category.amount)}</dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="mt-3 break-inside-avoid text-[10px]"><b>What this report covers:</b> {p.scope.join(" ")}</p>
      {p.reviewNote ? <p className={`mt-1.5 whitespace-pre-wrap ${wrap}`}><b>Review note:</b> {p.reviewNote}</p> : null}

      <div className="mt-10 grid break-inside-avoid grid-cols-4 gap-6">
        <Signature label="Requested by" name={p.requestedByName} date={formatDateTime(p.createdAt)} />
        <Signature label="Reviewed by Accounting" name={p.reviewedByName} date={p.reviewedAt ? formatDateTime(p.reviewedAt) : null} />
        <Signature label="Approved by" name={p.approvedByName} date={p.approvedAt ? formatDateTime(p.approvedAt) : null} />
        <Signature label="Cash received by" name={null} date={null} />
      </div>
    </section>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase">{label}</dt>
      <dd className={`font-semibold ${wrap}`}>{children}</dd>
    </div>
  );
}

function Signature({ label, name, date }: { label: string; name: string | null; date: string | null }) {
  return (
    <div className="flex flex-col justify-end text-center">
      <p className={`font-medium ${wrap}`}>{name || "\u00a0"}</p>
      <div className="border-t border-black pt-0.5">
        <p className="text-[10px] uppercase">{label}</p>
        <p className="text-[9px]">{date ?? "\u00a0"}</p>
      </div>
    </div>
  );
}
