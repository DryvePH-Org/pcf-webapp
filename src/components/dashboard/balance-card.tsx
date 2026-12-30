import { Suspense } from "react";
import { CircleCheck, Info, Landmark, TriangleAlert } from "lucide-react";

import { MoneyTrailPanel } from "@/components/dashboard/money-trail-panel";
import { GlanceCard, Ring, type GlanceWidth } from "@/components/shared/glance";
import { MoneyText } from "@/components/shared/money-text";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Messages } from "@/i18n";
import { en } from "@/i18n/en";
import { cashAfterSettlements } from "@/lib/fund-cash";
import { boxShare, fundMoney, type FundRow } from "@/lib/home-money";
import { formatPHPBig } from "@/lib/money";
import type { MoneyTrail } from "@/lib/money-trail";

export type BalanceFund = FundRow;

// One short line that says whether this fund needs a look. A liquidation written to the sheet but not read back yet
// is the sheet catching up, not a mismatch: the red line shows only when the sheet, read after the last write,
// still differs. An administrator also sees the catching up, in amber.
type Words = Messages["dashboard"];

function Verdict({ m, trail, pending, admin = false }: { m: Words; trail?: MoneyTrail; pending: boolean; admin?: boolean }) {
  const sheetOff = trail?.sheetUnexplained != null && trail.sheetUnexplained !== 0;
  const catchingUp = (trail?.notReadBackTotal ?? 0) + (trail?.notInSheetTotal ?? 0);
  if (sheetOff) {
    return (
      <p className="flex items-start gap-2 text-sm font-medium text-late">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {m.sheetOffBy} <MoneyText value={Math.abs(trail?.sheetUnexplained ?? 0)} />. {m.openDetails}
      </p>
    );
  }
  if (admin && catchingUp > 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-wait">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {m.catchingUp} <MoneyText value={catchingUp} /> {m.catchingUpRest}
        </span>
      </p>
    );
  }
  if (pending || (trail && trail.difference !== 0)) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        {m.waitingSettle}
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 text-sm text-good">
      <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      {m.allMatches}
    </p>
  );
}

// The money trail takes several reads, so the card appears first and the trail-based parts fill in when it arrives.
async function VerdictSlot({ m, trail, pending, admin }: { m: Words; trail: Promise<MoneyTrail | undefined>; pending: boolean; admin: boolean }) {
  return <Verdict m={m} trail={await trail} pending={pending} admin={admin} />;
}
async function PanelSlot({ m, trail }: { m: Words; trail: Promise<MoneyTrail | undefined> }) {
  const resolved = await trail;
  return resolved ? <MoneyTrailPanel trail={resolved} m={m.trail} /> : null;
}

export function BalanceCard({ fund, trail, admin = false, holder = false, width, m = en.dashboard, h = en.home }: { fund: BalanceFund; trail: Promise<MoneyTrail | undefined>; admin?: boolean; /** the reader is the one who keeps this cash */ holder?: boolean; width?: GlanceWidth; m?: Words; h?: Messages["home"] }) {
  const cash = cashAfterSettlements(fund);
  const share = boxShare(fundMoney(fund));

  return (
    <GlanceCard icon={Landmark} title={fund.name} hint={fund.is_low ? m.runningLow : m.healthy} width={width}>
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex items-center gap-4">
          <Ring percent={share} big={`${share}%`} small={h.inBoxShort} low={fund.is_low} />
          <dl className="min-w-0 space-y-2">
            <div>
              <dt className="text-[13px] leading-snug text-muted-foreground">{holder ? h.shouldHold : h.shouldBeHeld}</dt>
              <dd className="text-[22px] leading-tight font-bold tracking-[-0.03em] tabular-nums">{formatPHPBig(cash.afterSettlements)}</dd>
            </div>
            <div>
              <dt className="text-[13px] leading-snug text-muted-foreground">{h.fullFund}</dt>
              <dd className="font-semibold tabular-nums">{formatPHPBig(fund.fund_amount)}</dd>
            </div>
          </dl>
        </div>

        <Suspense fallback={<Verdict m={m} pending={cash.pending} />}>
          <VerdictSlot m={m} trail={trail} pending={cash.pending} admin={admin} />
        </Suspense>

        <Dialog>
          <DialogTrigger render={<Button variant="secondary" className="mt-auto w-full" />}>{m.seeDetails}</DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{fund.name}</DialogTitle>
              <DialogDescription>{m.fullPicture}</DialogDescription>
            </DialogHeader>

            <div className="space-y-5">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-3 sm:col-span-2">
                  <dt className="font-medium">{m.cashHolding}</dt>
                  <dd className="font-heading text-2xl font-semibold"><MoneyText value={cash.afterSettlements} /></dd>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {cash.pending
                      ? m.holdingPending
                      : m.holdingSettled}
                  </p>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.cashRecorded}</dt>
                  <dd className="font-medium"><MoneyText value={fund.expected_cash} /></dd>
                  <p className="text-xs text-muted-foreground">{m.cashRecordedHint}</p>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.cashOut}</dt>
                  <dd className="font-medium"><MoneyText value={fund.released_vouchers_total} /> {m.of} <MoneyText value={fund.fund_amount} /></dd>
                  <p className="text-xs text-muted-foreground">{m.cashOutHint}</p>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.advancesPending}</dt>
                  <dd className="font-medium"><MoneyText value={fund.advances_pending_liquidation ?? 0} /></dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.returnsDue}</dt>
                  <dd className="font-medium"><MoneyText value={fund.returns_due ?? 0} /></dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{m.reimbursementsDue}</dt>
                  <dd className="font-medium"><MoneyText value={fund.reimbursements_due ?? 0} /></dd>
                </div>
              </dl>

              <Suspense fallback={<p className="text-sm text-muted-foreground">{m.workingOut}</p>}>
                <PanelSlot m={m} trail={trail} />
              </Suspense>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </GlanceCard>
  );
}
