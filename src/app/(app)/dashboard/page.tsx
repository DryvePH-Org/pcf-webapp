import { Suspense } from "react";
import Link from "@/components/shared/link";
import { Wallet } from "lucide-react";

import { BalanceCard } from "@/components/dashboard/balance-card";
import { MyCharts } from "@/components/dashboard/my-charts";
import { DoNow } from "@/components/home/do-now";
import { HoldingCard, HoldingHero } from "@/components/home/holding";
import { MyRequests } from "@/components/home/my-requests";
import { CardSkeleton, CashOutByMonth, LatestChanges, LateReceipts, loadLateReceipts } from "@/components/home/slow-cards";
import { PageHeader } from "@/components/layout/page-header";
import { RequestBudgetButton } from "@/components/requests/request-budget-button";
import { EmptyState } from "@/components/shared/empty-state";
import { GlanceCard, GlanceGrid, HeroCard, HowItWorks, onHero, SplitBar, type GlanceWidth } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getLang, getMessages } from "@/i18n/server";
import { countApprovals } from "@/lib/approvals-data";
import { requireUser } from "@/lib/auth";
import { ROLE_FLOW } from "@/lib/flow-text";
import { loadHolding } from "@/lib/home-holding";
import { addMoney, boxShare, fundMoney, type FundRow } from "@/lib/home-money";
import { loadHomeWork } from "@/lib/home-work";
import { formatPHPBig } from "@/lib/money";
import { loadMoneyTrails } from "@/lib/money-trail-load";
import type { MoneyTrail } from "@/lib/money-trail";
import { createClient } from "@/lib/supabase/server";
import { ask } from "@/lib/together";

const OPEN_REPLENISHMENTS = ["submitted", "accounting_approved", "approved"] as const;

// The funds this person may see, and what is on its way back to each.
async function loadFunds() {
  const db = await createClient();
  const [balances, funds, open] = await Promise.all([
    db.from("fund_balance_v").select("fund_id, name, fund_amount, released_vouchers_total, expected_cash, is_low, advances_pending_liquidation, returns_due, reimbursements_due").order("name"),
    db.from("funds").select("id, is_active"),
    db.from("replenishments").select("fund_id, total").in("status", [...OPEN_REPLENISHMENTS]),
  ]);
  const error = balances.error ?? funds.error ?? open.error;
  if (error) throw new Error(error.message);
  const active = new Set((funds.data ?? []).filter((fund) => fund.is_active).map((fund) => fund.id));
  const onTheWay = new Map<string, number>();
  for (const row of open.data ?? []) onTheWay.set(row.fund_id, (onTheWay.get(row.fund_id) ?? 0) + Number(row.total));
  return (balances.data ?? []).flatMap((row) => {
    if (!row.fund_id || !active.has(row.fund_id)) return [];
    const fund: FundRow = {
      fund_id: row.fund_id,
      name: row.name ?? "Fund",
      fund_amount: Number(row.fund_amount ?? 0),
      released_vouchers_total: Number(row.released_vouchers_total ?? 0),
      expected_cash: Number(row.expected_cash ?? 0),
      is_low: Boolean(row.is_low),
      advances_pending_liquidation: Number(row.advances_pending_liquidation ?? 0),
      returns_due: Number(row.returns_due ?? 0),
      reimbursements_due: Number(row.reimbursements_due ?? 0),
    };
    return [{ fund, money: fundMoney(fund, onTheWay.get(row.fund_id)) }];
  });
}

export default async function HomePage() {
  const user = await requireUser("/dashboard");
  const [messages, lang] = await Promise.all([getMessages(), getLang()]);
  const h = messages.home;
  const m = messages.dashboard;
  const { role } = user;
  const now = new Date();
  const isRequester = role === "requester";
  const seesCash = role === "custodian" || role === "admin";
  const seesFunds = seesCash || role === "accounting";
  const seesLate = seesCash || role === "approver";

  const fundsAsked = ask(seesFunds ? loadFunds() : Promise.resolve([]));
  // Where each fund's money is and why the app and the sheet can differ. Never blocks the page.
  const trails = fundsAsked.then((all) => loadMoneyTrails(all.map(({ fund }) => ({ id: fund.fund_id, amount: fund.fund_amount })))).catch(() => new Map<string, MoneyTrail>());

  // The slower lists start now and are waited for by their own cards.
  const late = seesLate ? loadLateReceipts() : null;
  late?.catch(() => undefined);

  const [holding, work, funds, approvals] = await Promise.all([loadHolding(), isRequester ? null : loadHomeWork(user), fundsAsked, role === "approver" ? countApprovals(role) : 0]);
  const total = addMoney(funds.map((item) => item.money));
  const share = boxShare(total);
  const lowFunds = funds.filter(({ fund }) => fund.is_low).map(({ fund }) => fund.name);
  // three in a row; what is left over on the last row shares it
  const fundWidth = (index: number): GlanceWidth => {
    const left = funds.length % 3;
    if (funds.length === 4 || (left === 2 && index >= funds.length - 2)) return "half";
    return left === 1 && index === funds.length - 1 ? "all" : "third";
  };
  const holdsCash = holding.items.length > 0;
  const held = { ...holding, lastMode: user.liquidationMode, now, h };

  const refills = (work?.replenishmentsToCheck ?? 0) + (work?.cashToHandOver ?? 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={h.hello(user.full_name.split(" ")[0] || user.full_name)}
        description={h.say[role]}
        // a requester with no cash has this button on the card right below
        actions={isRequester && !holdsCash ? undefined : <RequestBudgetButton label={h.ask} blocked={Boolean(holding.block)} className="max-sm:w-full" />}
      />

      <GlanceGrid>
        {isRequester ? <HoldingHero {...held} /> : <HoldingCard {...held} />}

        {seesCash && funds.length > 0 ? (
          <HeroCard
            ring={{ percent: share, big: `${share}%`, small: h.inBoxShort }}
            title={h.inBox(formatPHPBig(total.box))}
            say={`${h.outOf(formatPHPBig(total.fund), funds.length)} ${lowFunds.length ? h.low(lowFunds) : h.enough}`}
            chips={role === "admin" ? [h.withPeople(formatPHPBig(total.people))] : funds.length > 1 && funds.length <= 4 ? funds.map(({ fund, money }) => `${fund.name} ${boxShare(money)}%`) : []}
          >
            <Button size="xl" className={cn(onHero, "max-sm:w-full")} nativeButton={false} render={<Link href="/replenishments" />}>{h.openReplenishments}</Button>
          </HeroCard>
        ) : null}
        {role === "approver" ? (
          <HeroCard ring={{ percent: approvals ? 100 : 0, big: String(approvals), small: h.forYou }} title={approvals ? h.approvals(approvals) : h.nothingForYou} say={approvals ? h.approvalsSay : h.smallOnesGo}>
            <Button size="xl" className={cn(onHero, "max-sm:w-full")} nativeButton={false} render={<Link href="/approvals" />}>{h.openApprovals}</Button>
          </HeroCard>
        ) : null}
        {role === "accounting" ? (
          <HeroCard ring={{ percent: refills ? 100 : 0, big: String(refills), small: h.forYou }} title={refills ? h.refills(refills) : h.nothingForYou} say={refills ? h.refillsSay : h.noRefills}>
            <Button size="xl" className={cn(onHero, "max-sm:w-full")} nativeButton={false} render={<Link href="/replenishments" />}>{h.openReplenishments}</Button>
          </HeroCard>
        ) : null}

        {work ? <DoNow work={work} h={h} role={role} width={seesCash && funds.length === 0 ? "all" : "seven"} /> : null}

        {isRequester && !holdsCash ? (
          <GlanceCard icon={Wallet} title={h.how} hint={ROLE_FLOW.requester.title[lang]} width="five">
            <Steps role={role} lang={lang} />
          </GlanceCard>
        ) : null}

        {funds.length > 0 ? (
          <GlanceCard icon={Wallet} title={h.money} hint={h.moneyHint} width={seesLate ? "seven" : "all"} value={formatPHPBig(total.fund)}>
            <SplitBar
              parts={[
                { label: h.parts.box, value: total.box, text: formatPHPBig(total.box) },
                { label: h.parts.people, value: total.people, text: formatPHPBig(total.people) },
                { label: h.parts.spent, value: total.spent, text: formatPHPBig(total.spent) },
                { label: h.parts.onTheWay, value: total.onTheWay, text: formatPHPBig(total.onTheWay) },
              ]}
            />
          </GlanceCard>
        ) : null}
        {late ? (
          <Suspense fallback={<CardSkeleton className="@xl:col-span-2 @5xl:col-span-5" />}>
            <LateReceipts late={late} role={role} now={now} width={funds.length ? "five" : "all"} h={h} />
          </Suspense>
        ) : null}

        {funds.map(({ fund }, index) => (
          <BalanceCard key={fund.fund_id} fund={fund} trail={trails.then((all) => all.get(fund.fund_id))} admin={role === "admin"} holder={role === "custodian"} width={fundWidth(index)} m={m} h={h} />
        ))}

        <Suspense fallback={isRequester ? <CardSkeleton className="@xl:col-span-2 @5xl:col-span-12" /> : null}>
          <MyRequests user={user} always={isRequester} width={isRequester && holding.items.length === 1 ? "five" : "all"} h={h} words={m} />
        </Suspense>

        {role === "admin" || role === "accounting" ? (
          <Suspense fallback={<CardSkeleton className="@xl:col-span-2 @5xl:col-span-7" />}>
            <CashOutByMonth width={role === "admin" ? "seven" : "all"} h={h} />
          </Suspense>
        ) : null}
        {role === "admin" ? (
          <Suspense fallback={<CardSkeleton className="@xl:col-span-2 @5xl:col-span-5" />}>
            <LatestChanges h={h} w={messages.audit} />
          </Suspense>
        ) : null}
      </GlanceGrid>

      {seesCash && funds.length === 0 ? (
        <EmptyState icon={Wallet} title={role === "custodian" ? m.noFundCustodian : m.noFundAdmin} description={role === "custodian" ? m.noFundCustodianHint : m.noFundAdminHint} />
      ) : null}

      <Suspense fallback={null}>
        <MyCharts m={m.charts} />
      </Suspense>

      {isRequester && !holdsCash ? null : (
        <HowItWorks title={h.how}>
          <p className="font-semibold">{ROLE_FLOW[role].title[lang]}</p>
          <Steps role={role} lang={lang} />
          <p>
            <Link href="/flow" className="tap-link font-semibold text-brand-text underline underline-offset-4">{h.wholeFlow}</Link>
          </p>
        </HowItWorks>
      )}
    </div>
  );
}

function Steps({ role, lang }: { role: keyof typeof ROLE_FLOW; lang: "en" | "tl" }) {
  return (
    <ol className="space-y-2.5">
      {ROLE_FLOW[role].steps.map((step, index) => (
        <li key={step.en} className="flex items-start gap-3 text-sm leading-snug">
          <span aria-hidden className="grid size-6.5 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-text">{index + 1}</span>
          <span className="pt-0.5">{step[lang]}</span>
        </li>
      ))}
    </ol>
  );
}
