"use client";

import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatPHP, parseMoney } from "@/lib/money";

export type ChecklistVoucher = {
  id: string;
  pcv_number: string;
  payee: string;
  voucher_date: string;
  amount: string;
};

export function checkedTotal(vouchers: ChecklistVoucher[], checked: string[]) {
  const centavos = vouchers
    .filter((voucher) => checked.includes(voucher.id))
    .reduce((sum, voucher) => sum + (parseMoney(voucher.amount) ?? 0), 0);
  return centavos / 100;
}

// A list of vouchers to tick, with the running total of the ticked ones.
export function VoucherChecklist({
  vouchers,
  checked,
  onChange,
  disabled,
  totalLabel,
}: {
  vouchers: ChecklistVoucher[];
  checked: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  totalLabel: string;
}) {
  const w = useMessages().replenishments.list;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {w.chosen(checked.length, vouchers.length)}
        </span>
        <span className="flex gap-1">
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange(vouchers.map((voucher) => voucher.id))}>
            {w.all}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange([])}>
            {w.none}
          </Button>
        </span>
      </div>
      <div className="max-h-72 space-y-1 overflow-y-auto">
        {vouchers.map((voucher) => (
          <label key={voucher.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-background px-3 py-1.5 text-sm hover:bg-accent has-checked:bg-brand-soft">
            <input
              type="checkbox"
              className="size-5 accent-brand-strong"
              disabled={disabled}
              checked={checked.includes(voucher.id)}
              onChange={(event) =>
                onChange(event.target.checked ? [...checked, voucher.id] : checked.filter((id) => id !== voucher.id))
              }
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{voucher.pcv_number}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {voucher.voucher_date} · {voucher.payee}
              </span>
            </span>
            <span className="tabular-nums">{formatPHP(voucher.amount)}</span>
          </label>
        ))}
      </div>
      <p className="flex justify-between border-t pt-2 text-sm font-medium">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{formatPHP(checkedTotal(vouchers, checked))}</span>
      </p>
    </div>
  );
}
