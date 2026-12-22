import { Suspense } from "react";
import { CircleCheck, Info, TriangleAlert, Wallet } from "lucide-react";

import { MoneyTrailPanel } from "@/components/dashboard/money-trail-panel";
import { MoneyText } from "@/components/shared/money-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Messages } from "@/i18n";
import { en } from "@/i18n/en";
import { cashAfterSettlements } from "@/lib/fund-cash";
import type { MoneyTrail } from "@/lib/money-trail";
import { cn } from "@/lib/utils";

export type BalanceFund = {
  fund_id: string;
  name: string;
  fund_amount: number;
  released_vouchers_total: number;
  expected_cash: number;
  is_low: boolean;
  advances_pending_liquidation?: number;
  returns_due?: number;
  reimbursements_due?: number;
};

// One short line that says whether this fund needs a look. A liquidation written to the sheet but not read back yet
// is the sheet catching up, not a mismatch: the red line shows only when the sheet, read after the last write,
// still differs. An administrator also sees the catching up, in amber.
type Words = Messages["dashboard"];

function Verdict({ m, trail, pending, admin = false }: { m: Words; trail?: MoneyTrail; pending: boolean; admin?: boolean }) {
  const sheetOff = trail?.sheetUnexplained != null && trail.sheetUnexplained !== 0;
  const catchingUp = (trail?.notReadBackTotal ?? 0) + (trail?.notInSheetTotal ?? 0);
  if (sheetOff) {
    return (
      <p className="flex items-start gap-2 text-sm font-medium text-destructive">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {m.sheetOffBy} <MoneyText value={Math.abs(trail?.sheetUnexplained ?? 0)} />. {m.openDetails}
      </p>
    );
  }
  if (admin && catchingUp > 0) {
    return (
      <p className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400">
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
    <p className="flex items-start gap-2 text-sm text-emerald-700 dark:text-emerald-400">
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

export function BalanceCard({ fund, trail, admin = false, m = en.dashboard }: { fund: BalanceFund; trail: Promise<MoneyTrail | undefined>; admin?: boolean; m?: Words }) {
  const releasedPct = fund.fund_amount > 0 ? Math.min(100, Math.max(0, (fund.released_vouchers_total / fund.fund_amount) * 100)) : 0;
  const cash = cashAfterSettlements(fund);

  return (
    <Card>
      <CardHeader>
        <CardAction>
          <Badge variant={fund.is_low ? "destructive" : "secondary"}>{fund.is_low ? m.lowBalance : m.healthy}</Badge>
        </CardAction>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4 text-muted-foreground" />
          {fund.name}
        </CardTitle>
        <CardDescription>{m.cashHolding}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="font-heading text-3xl font-semibold tracking-tight">
          <MoneyText value={cash.afterSettlements} />
        </p>

        <div
          role="progressbar"
          aria-label={m.fundOut(fund.name, Math.round(releasedPct))}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(releasedPct)}
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div className={cn("h-full rounded-full transition-[width]", fund.is_low ? "bg-destructive" : "bg-primary")} style={{ width: `${releasedPct}%` }} />
        </div>

        <Suspense fallback={<Verdict m={m} pending={cash.pending} />}>
          <VerdictSlot m={m} trail={trail} pending={cash.pending} admin={admin} />
        </Suspense>

        {fund.is_low ? (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {m.runningLow}
          </p>
        ) : null}

        <Dialog>
          <DialogTrigger render={<Button variant="outline" className="w-full sm:w-auto" />}>{m.seeDetails}</DialogTrigger>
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
      </CardContent>
    </Card>
  );
}
