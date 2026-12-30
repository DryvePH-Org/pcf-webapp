import { SplitBar } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { formatPHPBig } from "@/lib/money";

/** Who may release how much from a fund: the custodian up to the limit, the approver first above it. */
export function FundRule({ amount, limit, w }: { amount: number; limit: number; w: Messages["funds"]["rule"] }) {
  const over = Math.max(0, amount - limit);
  return (
    <SplitBar
      parts={[
        { label: w.upTo, value: Math.min(limit, amount), text: formatPHPBig(limit) },
        ...(over > 0 ? [{ label: w.above, value: over, text: formatPHPBig(limit) }] : []),
      ]}
    />
  );
}
