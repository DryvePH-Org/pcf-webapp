import Link from "@/components/shared/link";
import { Camera, HandCoins } from "lucide-react";

import { CreateLiquidationButton } from "@/components/liquidations/create-liquidation-button";
import { DailyLiquidationReminder } from "@/components/liquidations/daily-reminder";
import { RequestBudgetButton } from "@/components/requests/request-budget-button";
import { GlanceCard, HeroCard, onHero, Pill, type GlanceWidth } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { formatDateTime, todayInAppTz } from "@/lib/dates";
import type { Holding } from "@/lib/home-holding";
import { cn } from "@/lib/utils";
import { hoursLeft } from "@/lib/home-money";
import { formatPHPBig } from "@/lib/money";
import { LIQUIDATION_HOURS } from "@/lib/monitor";

type Props = { items: Holding[]; block: string | null; remind: string | null; lastMode: "quick" | "normal" | null; now: Date; h: Messages["home"] };

function SendReceipts({ item, lastMode, h, className }: { item: Holding; lastMode: Props["lastMode"]; h: Messages["home"]; className?: string }) {
  return item.liquidationId ? (
    <Button size="xl" className={className} nativeButton={false} render={<Link href={`/liquidations/${item.liquidationId}`} />}>
      <Camera />
      {h.keepGoing}
    </Button>
  ) : (
    <CreateLiquidationButton voucherId={item.voucherId} lastMode={lastMode} className={className} />
  );
}

const sentence = (item: Holding, h: Messages["home"]) => (item.overdue ? h.sendNow(item.ref) : h.sendBy(item.ref, formatDateTime(item.dueAt)));
const Remind = ({ id }: { id: string | null }) => (id ? <DailyLiquidationReminder userId={id} date={todayInAppTz()} /> : null);

/** For a requester this is what the page is about: the cash in hand and how long is left. */
export function HoldingHero({ items, block, remind, lastMode, now, h }: Props) {
  if (items.length === 0) {
    return (
      <HeroCard width="seven" ring={{ percent: 0, big: "₱0", small: h.withYou }} title={h.noCash} say={h.noCashSay}>
        <RequestBudgetButton label={h.ask} blocked={Boolean(block)} className={cn(onHero, "max-sm:w-full")} />
      </HeroCard>
    );
  }
  const width: GlanceWidth = items.length === 1 ? "seven" : "half";
  return (
    <>
      <Remind id={remind} />
      {items.map((item) => {
        const left = hoursLeft(item.dueAt, now);
        return (
          <HeroCard
            key={item.voucherId}
            width={width}
            ring={{ percent: (left / LIQUIDATION_HOURS) * 100, big: String(Math.abs(left)), small: left >= 0 && !item.overdue ? h.hoursLeft : h.hoursLate }}
            title={h.youHave(formatPHPBig(item.amount))}
            say={
              <>
                {sentence(item, h)} {block ? h.sendFirst : h.oneMore}
              </>
            }
            chips={[item.fund]}
          >
            <SendReceipts item={item} lastMode={lastMode} h={h} className={cn(onHero, "max-sm:w-full")} />
          </HeroCard>
        );
      })}
    </>
  );
}

/** For everyone else who also holds cash: a white card above their own work. */
export function HoldingCard({ items, remind, lastMode, now, h }: Props) {
  if (items.length === 0) return null;
  return (
    <>
      <Remind id={remind} />
      {items.map((item) => {
        const left = hoursLeft(item.dueAt, now);
        return (
          <GlanceCard key={item.voucherId} icon={HandCoins} title={h.youHave(formatPHPBig(item.amount))} hint={`${sentence(item, h)} ${item.fund}.`} width={items.length === 1 ? "all" : "half"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Pill tone={item.overdue ? "late" : "wait"}>
                {Math.abs(left)} {item.overdue ? h.hoursLate : h.hoursLeft}
              </Pill>
              <SendReceipts item={item} lastMode={lastMode} h={h} />
            </div>
          </GlanceCard>
        );
      })}
    </>
  );
}
