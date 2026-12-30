import { ArrowRight, Banknote, CircleCheck, ClipboardCheck, Clock, FileSpreadsheet, History, RefreshCw, UserCheck, type LucideIcon } from "lucide-react";
import Link from "@/components/shared/link";
import type { SupabaseClient } from "@supabase/supabase-js";

import { PageHeader } from "@/components/layout/page-header";
import { ReplenishmentEligibilityPanel } from "@/components/replenishments/eligibility-panel";
import { NewReplenishmentButton } from "@/components/replenishments/new-replenishment-button";
import type { ReplenishmentFundOption, ReplenishmentListRow } from "@/components/replenishments/types";
import { CsvExportButton } from "@/components/shared/csv-export-button";
import { CashLine, GlanceCard, GlanceGrid, HeroCard, HowItWorks, Lines, Nothing, onHero, Pill, type PillTone } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatPHPBig } from "@/lib/money";
import { canPerform } from "@/lib/permissions";
import { isReplenishmentStatus, REPLENISHMENT_STATUS_LABELS } from "@/lib/replenishment-status";
import { hoursUntil, replenishmentTurn } from "@/lib/replenishment-turn";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { WorkflowDatabase } from "@/lib/workflow";

const OPEN = ["draft", "submitted", "accounting_approved", "approved"] as const;
const STAGES = ["submitted", "accounting_approved", "approved", "closed"] as const;
type Stage = (typeof STAGES)[number];
const ICON: Record<Stage, LucideIcon> = { submitted: ClipboardCheck, accounting_approved: UserCheck, approved: Banknote, closed: CircleCheck };
const PER_PAGE = 20;
const COLUMNS = "id, request_no, fund_id, status, total, requested_by, reviewed_by, approver_id, approver_due_at, created_at, replenishment_items(count)";
type Row = { id: string; request_no: string; fund_id: string; status: string; total: number; requested_by: string | null; reviewed_by: string | null; approver_id: string | null; approver_due_at: string | null; created_at: string; replenishment_items: { count: number }[] };
type Answer = { data: Row[] | null; error: { message: string } | null; count: number | null };

export default async function ReplenishmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const number = (key: string) => (/^\d{1,6}$/.test(String(params[key] ?? "")) ? Math.max(1, Number(params[key])) : 1);
  const page = number("page");
  const stage = STAGES.find((one) => one === params.stage) ?? null;
  const user = await requireUser("/replenishments");
  const [supabase, messages] = await Promise.all([createClient(), getMessages()]);
  const db = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  const w = messages.replenishments;
  const now = new Date();
  const canCreate = canPerform(user.role, "replenishment.create");

  const list = () => db.from("replenishments").select(COLUMNS, { count: "exact" }).order("created_at", { ascending: false }).order("id");
  const [openResult, pastResult, closedCount, fundsResult, eligibleResult] = await Promise.all([
    list().in("status", [...OPEN]).limit(500) as unknown as PromiseLike<Answer>,
    list().in("status", stage === "closed" ? ["closed"] : ["closed", "rejected"]).range((page - 1) * PER_PAGE, page * PER_PAGE - 1) as unknown as PromiseLike<Answer>,
    db.from("replenishments").select("id", { count: "exact", head: true }).eq("status", "closed"),
    supabase.from("funds").select("id, name"),
    canCreate ? supabase.rpc("replenishment_fund_options") : { data: [], error: null },
  ]);
  const error = openResult.error ?? pastResult.error ?? closedCount.error ?? fundsResult.error ?? eligibleResult.error;
  if (error) throw new Error(error.message);

  const fundNames = new Map((fundsResult.data ?? []).map((fund) => [fund.id, fund.name]));
  const open = openResult.data ?? [];
  const past = pastResult.data ?? [];
  const pastTotal = pastResult.count ?? 0;
  const people = [...new Set([...open, ...past].flatMap((row) => (row.requested_by ? [row.requested_by] : [])))];
  const profiles = people.length ? await supabase.from("profiles").select("id, full_name").in("id", people) : { data: [], error: null };
  if (profiles.error) throw new Error(profiles.error.message);
  const names = new Map((profiles.data ?? []).map((profile) => [profile.id, profile.full_name]));

  const read = (row: Row) => {
    const status = isReplenishmentStatus(row.status) ? row.status : "draft";
    const view: ReplenishmentListRow = {
      id: row.id, request_no: row.request_no, fund_name: fundNames.get(row.fund_id) ?? "—", status, total: String(row.total), voucher_count: row.replenishment_items[0]?.count ?? 0,
      requested_by_name: (row.requested_by && names.get(row.requested_by)) || "—", created_at: row.created_at,
    };
    const left = status === "accounting_approved" ? hoursUntil(row.approver_due_at, now) : null;
    const { mine } = replenishmentTurn({ status, fundId: row.fund_id, requestedBy: row.requested_by, reviewedBy: row.reviewed_by, approverId: row.approver_id }, user);
    return { ...view, left, mine };
  };
  type Item = ReturnType<typeof read>;
  const rows = open.map(read);
  const finished = past.map(read);
  // the approver's clock first, then the longest waiting
  const urgent = (a: Item, b: Item) => (a.left ?? 1000) - (b.left ?? 1000) || a.created_at.localeCompare(b.created_at);
  const waiting = rows.filter((row) => row.mine).sort(urgent);
  const shown = stage ? rows.filter((row) => row.status === stage) : rows;
  const mine = shown.filter((row) => row.mine).sort(urgent);
  const rest = shown.filter((row) => !row.mine).sort(urgent);

  const options: ReplenishmentFundOption[] = (eligibleResult.data ?? []).map((fund) => ({ ...fund, total: String(fund.total) }));
  const ready = options.reduce((sum, fund) => sum + Math.round(Number(fund.total) * 100), 0) / 100;
  const readyCount = options.reduce((sum, fund) => sum + Number(fund.voucher_count), 0);
  const readyChips = options.length > 1 ? options.map((fund) => `${fund.fund_name} ${formatPHPBig(Number(fund.total))}`) : [];

  const line = (row: Item) => {
    const time = row.left === null ? "" : row.left > 0 ? w.dueIn(w.time(row.left)) : w.overdue(w.time(-row.left));
    const late = row.left !== null && row.left <= 0;
    const tone: PillTone = row.status === "closed" ? "good" : row.status === "rejected" || late ? "late" : row.status === "draft" ? "none" : "wait";
    return (
      <CashLine
        key={row.id}
        href={`/replenishments/${row.id}`}
        face={row.fund_name}
        title={row.fund_name}
        note={[row.request_no, w.vouchers(row.voucher_count), row.requested_by_name, formatDate(row.created_at), late ? "" : time].filter(Boolean).join(" · ")}
        amount={formatPHPBig(Number(row.total))}
        pill={<Pill tone={tone}><span className="first-letter:uppercase">{late ? time : w.status[row.status]}</span></Pill>}
      />
    );
  };
  const pages = Math.max(1, Math.ceil(pastTotal / PER_PAGE));
  const go = (next: { stage?: Stage | null; page?: number }) => {
    const query = new URLSearchParams();
    const to = next.stage === undefined ? stage : next.stage;
    if (to) query.set("stage", to);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/replenishments${query.size ? `?${query}` : ""}`;
  };
  const exported = [...(stage === "closed" || page > 1 ? [] : shown), ...(stage && stage !== "closed" ? [] : finished)];

  const readySay = readyCount ? w.readySay(readyCount) : w.notReadySay;

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />

      <GlanceGrid>
        {user.role !== "custodian" ? (
          <HeroCard
            width={canCreate ? "seven" : "all"}
            ring={{ percent: waiting.length ? 100 : 0, big: String(waiting.length), small: w.forYou }}
            title={waiting.length ? w.waiting(waiting.length) : w.nothingWaiting}
            say={waiting.length ? w.waitingSay[user.role] : w.nothingWaitingSay}
          >
            {waiting.length ? <Button size="xl" className={cn("max-sm:w-full", onHero)} nativeButton={false} render={<Link href={`/replenishments/${waiting[0].id}`} />}><ArrowRight />{w.openFirst}</Button> : null}
          </HeroCard>
        ) : null}
        {user.role === "custodian" ? (
          <HeroCard width="all" ring={{ percent: readyCount ? 100 : 0, big: String(readyCount), small: w.readyShort }} title={readyCount ? w.ready(formatPHPBig(ready)) : w.notReady} say={readySay} chips={readyChips}>
            <NewReplenishmentButton funds={options} className={onHero} />
          </HeroCard>
        ) : canCreate ? (
          <GlanceCard icon={RefreshCw} title={w.readyTitle} hint={readySay} width="five" value={formatPHPBig(ready)}>
            {readyChips.length ? <p className="text-[13px] text-muted-foreground tabular-nums">{readyChips.join(" · ")}</p> : null}
            <div className="mt-auto"><NewReplenishmentButton funds={options} /></div>
          </GlanceCard>
        ) : null}
      </GlanceGrid>

      <nav aria-label={w.stepsLabel}>
        <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {STAGES.map((one) => {
            const at = rows.filter((row) => row.status === one);
            const many = one === "closed" ? (closedCount.count ?? 0) : at.length;
            const Icon = ICON[one];
            const on = stage === one;
            return (
              <li key={one} className="min-w-0">
                <Link
                  href={go({ stage: on ? null : one })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn("flex h-full flex-col gap-1 rounded-[1.125rem] bg-card px-3.5 py-3 shadow-[0_1px_2px_#0000000a] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50", on ? "ring-2 ring-brand" : "ring-1 ring-foreground/[0.03] dark:ring-foreground/10")}
                >
                  <span className="flex items-center gap-1.5 text-[13px] leading-tight font-semibold"><Icon className="size-4 shrink-0 text-brand-text" aria-hidden />{w.stages[one]}</span>
                  <span className={cn("mt-auto text-[28px] leading-none font-bold tracking-[-0.04em] tabular-nums", !many && "text-muted-foreground")}>{many}</span>
                  <span className="text-[13px] leading-snug text-muted-foreground tabular-nums">{one === "closed" ? w.stageClosedHint : many ? formatPHPBig(at.reduce((sum, row) => sum + Math.round(Number(row.total) * 100), 0) / 100) : w.stageNone}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex flex-wrap gap-2 sm:justify-end">
        <Button variant="outline" className="h-10 max-sm:flex-1 max-sm:px-3 max-sm:text-[13px]" nativeButton={false} render={<Link href="/replenishments/summary" />}><FileSpreadsheet />{w.summary}</Button>
        <CsvExportButton
          filename={`replenishments-page-${page}.csv`}
          label={w.exportPage}
          className="h-10 px-4 text-sm max-sm:flex-1 max-sm:px-3 max-sm:text-[13px]"
          header={["Request", "Fund", "Total expenses", "Status", "Vouchers"]}
          rows={exported.map((row) => [row.request_no, row.fund_name, row.total, REPLENISHMENT_STATUS_LABELS[row.status], row.voucher_count])}
        />
      </div>

      <LoadingArea>
      <GlanceGrid>
        {mine.length ? <GlanceCard icon={ClipboardCheck} title={w.yours} hint={w.yoursHint} width="all" value={String(mine.length)}><Lines>{mine.map(line)}</Lines></GlanceCard> : null}
        {stage !== "closed" && (rest.length || !mine.length) ? (
          <GlanceCard icon={Clock} title={stage ? w.stages[stage] : w.open} hint={w.openHint} width="all" value={String(rest.length)}>
            {rest.length ? <Lines>{rest.map(line)}</Lines> : <Nothing icon={RefreshCw}>{stage ? w.nothingStage : w.nothingOpen}</Nothing>}
          </GlanceCard>
        ) : null}
        {!stage || stage === "closed" ? (
          <GlanceCard icon={History} title={stage ? w.stages.closed : w.finished} hint={stage ? w.stageClosedHint : w.finishedHint} width="all" value={String(pastTotal)}>
            {finished.length ? <Lines>{finished.map(line)}</Lines> : <Nothing>{w.nothingFinished}</Nothing>}
            {pages > 1 ? (
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                {page > 1 ? <Button variant="outline" nativeButton={false} render={<Link href={go({ page: page - 1 })} />}>{w.newer}</Button> : <span />}
                <span className="tabular-nums">{w.pageOf(page, pages)}</span>
                {page < pages ? <Button variant="outline" nativeButton={false} render={<Link href={go({ page: page + 1 })} />}>{w.older}</Button> : <span />}
              </div>
            ) : null}
          </GlanceCard>
        ) : null}
        {stage ? null : <ReplenishmentEligibilityPanel page={number("queue")} w={w} />}
      </GlanceGrid>
      </LoadingArea>
      {stage ? <p className="text-center"><Link href="/replenishments" scroll={false} className="tap-link text-sm font-semibold text-brand-text underline-offset-4 hover:underline">{w.showAll}</Link></p> : null}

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
