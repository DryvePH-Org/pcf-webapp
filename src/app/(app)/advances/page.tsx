import { Banknote, CalendarDays, CircleCheck, ClipboardCheck, Clock, Download, HandCoins, History, MessageSquareText, ReceiptText, Scale, Search, type LucideIcon } from "lucide-react";
import Link from "@/components/shared/link";

import { AdvanceLine } from "@/components/advances/advance-line";
import { PageHeader } from "@/components/layout/page-header";
import { RequestBudgetButton } from "@/components/requests/request-budget-button";
import { GlanceCard, GlanceGrid, HowItWorks, Lines, Nothing } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { GoForm } from "@/components/shared/go-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getMessages } from "@/i18n/server";
import { advancesHref, advanceWork, isSearch, matches, readFilters, STAGES, type Advance, type Filters, type Stage } from "@/lib/advances";
import { loadAdvances, loadHolders, loadPast, PAST_PAGE } from "@/lib/advances-data";
import { requireUser } from "@/lib/auth";
import { formatPHPBig } from "@/lib/money";
import { canPerform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const ICON: Record<Stage, LucideIcon> = { asked: MessageSquareText, ready: Banknote, out: HandCoins, check: ReceiptText, settle: Scale, done: CircleCheck };
const SHOWN = 20;
const chip = "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11";
const chipOff = "bg-card ring-1 ring-input ring-inset hover:bg-accent";
const chipOn = "bg-foreground text-background";

export default async function AdvancesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("/advances");
  const params = await searchParams;
  const filters = readFilters(params);
  const number = (key: string, fallback: number, most: number) => { const value = Number(params[key]); return Number.isSafeInteger(value) && value > 0 ? Math.min(value, most) : fallback; };
  const page = number("page", 1, 500);
  const shown = number("show_rows", SHOWN, 5000);
  const now = new Date();
  const isRequester = user.role === "requester";
  const searching = isSearch(filters);
  // a search looks through the finished ones too; a step or a quick filter is about the open ones
  const wantsPast = filters.stage === "past" || (searching && !filters.stage && !filters.show);

  const [messages, book, holders, past, block] = await Promise.all([
    getMessages(),
    loadAdvances(),
    loadHolders(),
    wantsPast ? loadPast(filters, page) : null,
    createClient().then((db) => db.rpc("my_request_block")),
  ]);
  const w = messages.advances;
  const h = messages.home;
  const seesAll = user.role === "approver" || user.role === "admin";

  const open = book.rows.filter((row) => matches(row, filters));
  const list = filters.stage === "past" ? [] : filters.stage ? open.filter((row) => row.where === filters.stage) : open;
  const mine = list.filter((row) => row.mine);
  const rest = list.filter((row) => !row.mine);
  const quick = book.rows.filter((row) => matches(row, { ...filters, show: "" }));
  const late = quick.filter((row) => row.hoursLeft !== null && row.hoursLeft <= 0).length;
  const flagged = quick.filter((row) => row.flagged).length;
  const hasOwn = !isRequester && (filters.mine || book.rows.some((row) => row.own));
  const go = (change: Partial<Filters>, extra?: Record<string, string>) => advancesHref({ ...filters, ...change }, extra);
  const line = (row: Advance) => <AdvanceLine key={row.key} row={row} role={user.role} holders={holders} now={now} w={w} showFund={!filters.fund && book.funds.length > 1} showTags={seesAll} />;
  const pastPages = Math.max(1, Math.ceil((past?.total ?? 0) / PAST_PAGE));
  const exportQuery = advancesHref(filters).split("?")[1];

  const tileAmount = (stage: Stage, rows: Advance[]) => {
    if (stage === "settle") {
      const { takeBack, payOut } = advanceWork(rows.map((row) => ({ ...row, mine: true, flagged: false }))).settlements;
      if (takeBack && payOut) return h.takeAndPay(formatPHPBig(takeBack), formatPHPBig(payOut));
      return takeBack ? h.takeBack(formatPHPBig(takeBack)) : payOut ? h.payOut(formatPHPBig(payOut)) : w.approverFirst;
    }
    return formatPHPBig(rows.reduce((total, row) => total + Math.round((stage === "done" ? (row.spent ?? 0) : row.amount) * 100), 0) / 100);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={isRequester ? w.titleMine : w.title}
        description={isRequester ? w.descriptionMine : w.description}
        actions={
          <>
            <Button variant="outline" className="h-13 px-5 max-lg:order-last max-sm:w-13 max-sm:px-0" nativeButton={false} render={<a href={`/api/advances/export${exportQuery ? `?${exportQuery}` : ""}`} download="cash-advances.csv" />}>
              <Download />
              <span className="max-sm:sr-only">{w.download}</span>
            </Button>
            {canPerform(user.role, "voucher.create") ? (
              <Button size="xl" variant="outline" className="max-sm:flex-1" nativeButton={false} render={<Link href="/vouchers/new" />}>
                <ReceiptText />
                {w.newVoucher}
              </Button>
            ) : null}
            <RequestBudgetButton label={w.ask} blocked={Boolean(block.data)} className={cn("max-lg:order-first", canPerform(user.role, "voucher.create") ? "max-sm:w-full" : "max-sm:flex-1")} />
          </>
        }
      />
      {block.data ? <p role="status" className="rounded-2xl bg-wait-soft px-4 py-3 text-sm font-medium text-wait">{block.data}</p> : null}

      <nav aria-label={w.stepsLabel}>
        <ul className="grid grid-cols-3 gap-2 xl:grid-cols-6">
          {STAGES.map((stage) => {
            const rows = open.filter((row) => row.where === stage);
            const Icon = ICON[stage];
            const on = filters.stage === stage;
            return (
              <li key={stage} className="min-w-0">
                <Link
                  href={go({ stage: on ? "" : stage })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn("flex h-full flex-col gap-1 rounded-[1.125rem] bg-card p-2.5 sm:px-3.5 sm:py-3 shadow-[0_1px_2px_#0000000a] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50", on ? "ring-2 ring-brand" : "ring-1 ring-foreground/[0.03] dark:ring-foreground/10")}
                >
                  <span className="flex items-start gap-1.5 text-[12px] leading-tight font-semibold sm:items-center sm:text-[13px]"><Icon className="size-4 shrink-0 text-brand-text max-sm:hidden" aria-hidden />{w.steps[stage][0]}</span>
                  <span className={cn("mt-auto text-[24px] leading-none sm:text-[28px] font-bold tracking-[-0.04em] tabular-nums", !rows.length && "text-muted-foreground")}>{rows.length}</span>
                  <span className="text-[12.5px] leading-snug text-muted-foreground tabular-nums max-sm:sr-only">{rows.length ? tileAmount(stage, rows) : w.steps[stage][1]}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label={w.fundLabel}>
          {book.funds.length > 1 ? (
            <>
              <Link href={go({ fund: "" })} scroll={false} aria-current={filters.fund ? undefined : "true"} className={cn(chip, filters.fund ? chipOff : chipOn)}>{w.allFunds}</Link>
              {book.funds.map((fund) => (
                <Link key={fund.id} href={go({ fund: fund.id })} scroll={false} aria-current={filters.fund === fund.id ? "true" : undefined} className={cn(chip, filters.fund === fund.id ? chipOn : chipOff)}>
                  {fund.name}
                  {fund.low ? <span className={cn("text-xs font-semibold", filters.fund === fund.id ? "" : "text-late")}>{w.cashLow}</span> : null}
                </Link>
              ))}
            </>
          ) : null}
          {hasOwn ? <Link href={go({ mine: !filters.mine })} scroll={false} aria-current={filters.mine ? "true" : undefined} className={cn(chip, filters.mine ? chipOn : chipOff)}>{w.onlyMine}</Link> : null}
          {late || filters.show === "late" ? <Link href={go({ show: filters.show === "late" ? "" : "late", stage: "" })} scroll={false} aria-current={filters.show === "late" ? "true" : undefined} className={cn(chip, filters.show === "late" ? chipOn : "bg-late-soft text-late hover:bg-late-soft/70")}>{w.onlyLate(late)}</Link> : null}
          {flagged || filters.show === "flagged" ? <Link href={go({ show: filters.show === "flagged" ? "" : "flagged", stage: "" })} scroll={false} aria-current={filters.show === "flagged" ? "true" : undefined} className={cn(chip, filters.show === "flagged" ? chipOn : "bg-late-soft text-late hover:bg-late-soft/70")}>{w.onlyFlagged(flagged)}</Link> : null}
        </div>
        <GoForm key={advancesHref(filters)} action="/advances" role="search" className="flex w-full flex-wrap items-center gap-2 xl:w-auto xl:shrink-0 xl:flex-nowrap xl:items-start">
          {(["stage", "fund", "show"] as const).map((key) => (filters[key] ? <input key={key} type="hidden" name={key} value={filters[key]} /> : null))}
          {filters.mine ? <input type="hidden" name="mine" value="1" /> : null}
          <Input name="q" type="search" maxLength={100} defaultValue={filters.q} placeholder={w.searchHint} aria-label={w.search} className="min-w-0 flex-1 lg:w-68 lg:flex-none" />
          <Button type="submit" variant="outline" aria-label={w.search}><Search /></Button>
          <details className="group open:w-full lg:open:w-auto" open={Boolean(filters.from || filters.to)}>
            <summary className={cn(chip, chipOff, "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}><CalendarDays className="size-4" aria-hidden />{w.dates}</summary>
            <div className="mt-2 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              <label className="space-y-1 text-[13px] text-muted-foreground"><span>{w.from}</span><Input type="date" name="from" defaultValue={filters.from} /></label>
              <label className="space-y-1 text-[13px] text-muted-foreground"><span>{w.to}</span><Input type="date" name="to" defaultValue={filters.to} /></label>
            </div>
          </details>
          {searching ? <Button variant="ghost" nativeButton={false} render={<Link href={go({ q: "", from: "", to: "" })} />}>{w.clear}</Button> : null}
        </GoForm>
      </div>

      {searching ? <p role="status" className="text-sm text-muted-foreground">{w.found(list.length + (past?.total ?? 0))}</p> : null}

      <LoadingArea>
      <GlanceGrid>
        {mine.length ? (
          <GlanceCard icon={ClipboardCheck} title={w.yourTurn} hint={w.yourTurnHint} width="all" value={String(mine.length)}>
            <Lines>{mine.map(line)}</Lines>
          </GlanceCard>
        ) : null}
        {rest.length || (!mine.length && !(wantsPast && past?.rows.length) && filters.stage !== "past") ? (
          <GlanceCard
            icon={Clock}
            title={mine.length ? w.rest : filters.stage ? w.steps[filters.stage][0] : isRequester ? w.titleMine : w.others}
            hint={mine.length ? w.restHint : w.othersHint}
            width="all"
            value={String(rest.length)}
          >
            {rest.length ? <Lines>{rest.slice(0, shown).map(line)}</Lines> : <Nothing>{searching ? w.nothingFound : filters.stage || filters.show ? w.nothingStep : isRequester ? w.nothingMine : w.nothingOpen}</Nothing>}
            {rest.length > shown ? <Button variant="outline" nativeButton={false} render={<Link href={go({}, { show_rows: String(shown + SHOWN) })} scroll={false} />}>{w.more(Math.min(SHOWN, rest.length - shown))}</Button> : null}
          </GlanceCard>
        ) : null}
        {past && (past.rows.length || filters.stage === "past") ? (
          <GlanceCard icon={History} title={w.pastTitle} hint={w.pastHint} width="all" value={String(past.total)}>
            {past.rows.length ? <Lines>{past.rows.map(line)}</Lines> : <Nothing>{searching ? w.nothingFound : w.nothingStep}</Nothing>}
            {pastPages > 1 ? (
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                {page > 1 ? <Button variant="outline" nativeButton={false} render={<Link href={go({}, page > 2 ? { page: String(page - 1) } : {})} />}>{w.newer}</Button> : <span />}
                <span className="tabular-nums">{w.pageOf(page, pastPages)}</span>
                {page < pastPages ? <Button variant="outline" nativeButton={false} render={<Link href={go({}, { page: String(page + 1) })} />}>{w.older}</Button> : <span />}
              </div>
            ) : null}
          </GlanceCard>
        ) : null}
      </GlanceGrid>
      </LoadingArea>

      {!wantsPast && !filters.show ? (
        <p className="text-center"><Link href={go({ stage: "past" })} className="tap-link inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline"><History className="size-4" aria-hidden />{w.seePast}</Link></p>
      ) : null}

      <HowItWorks title={w.how}>
        <ol className="space-y-2.5">
          {w.howSteps.map(([name, text], index) => (
            <li key={name} className="flex items-start gap-3">
              <span aria-hidden className="grid size-6.5 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-text">{index + 1}</span>
              <span><b className="font-semibold">{name}</b> {text}</span>
            </li>
          ))}
        </ol>
      </HowItWorks>
    </div>
  );
}
