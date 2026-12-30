import { ArrowRight, ListOrdered, Send, Settings2, Table2, TriangleAlert } from "lucide-react";
import Link from "@/components/shared/link";

import { PageHeader } from "@/components/layout/page-header";
import { Facts, GlanceCard, GlanceGrid, HeroCard, HowItWorks, Lines, mainButton, Nothing, onHero, OpenLine, Pill, type PillTone, topButtons } from "@/components/shared/glance";
import { RetryButton } from "@/components/sheet-queue/retry-button";
import { AutoRefresh } from "@/components/sheets/delivery-progress";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { loadSheetQueue, type QueueRow } from "@/lib/grokbot/queue-data";
import { formatPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Words = Messages["sheets"]["queue"];
const SHOWN = 8;

/** One entry on its way or already written; it opens to say more. */
function QueueLine({ row, w }: { row: QueueRow; w: Words }) {
  const written = row.state === "written";
  const report = written && row.report && row.report.key !== "not_reported" ? row.report.key : null;
  const tone: PillTone = report === "read_failed" ? "late" : written && report !== "reading" ? "good" : row.state === "waiting" ? "none" : "wait";
  const when = row.state === "waiting" && row.position ? w.place(row.position) : row.state === "retry_wait" && row.notBefore ? w.nextTry(formatDateTime(row.notBefore)) : formatDateTime(row.updatedAt);
  return (
    <OpenLine
      face={row.fund}
      title={row.who ? `${row.title} · ${row.who}` : row.title}
      note={<>{row.fund} · {when}</>}
      amount={formatPHP(row.amount)}
      pill={<Pill tone={tone}>{report ? w.short[report] : row.label}</Pill>}
    >
      <p className="max-w-[70ch] text-[15px] leading-snug">{written && row.report ? row.report.detail : row.detail}</p>
      <Facts facts={[[w.facts.fund, row.fund], [w.facts.workbook, row.workbook || "—"], [w.facts.updated, formatDateTime(row.updatedAt)], ...(row.report ? [[w.facts.app, row.report.label] as [string, string]] : [])]} />
      <OpenRecord row={row} w={w} />
    </OpenLine>
  );
}

const OpenRecord = ({ row, w, className }: { row: QueueRow; w: Words; className?: string }) => (
  <Button variant="outline" className={cn("h-11", className)} nativeButton={false} render={<Link href={row.href} />}>
    {row.kind === "liquidation_approved" ? w.openLiquidation : w.openReplenishment}
    <ArrowRight />
  </Button>
);

export default async function SheetQueuePage() {
  const [user, messages] = await Promise.all([requireUser("/sheet-queue"), getMessages()]);
  const w = messages.sheets.queue;
  const { rows, health, checks } = await loadSheetQueue(user, w);
  const stopped = rows.filter((row) => row.state === "attention");
  const moving = rows
    .filter((row) => row.state === "waiting" || row.state === "retry_wait" || row.state === "sending")
    .sort((a, b) => Number(b.state === "sending") - Number(a.state === "sending") || a.createdAt.localeCompare(b.createdAt));
  const written = rows.filter((row) => row.state === "written");
  const sending = moving.filter((row) => row.state === "sending").length;
  const only = stopped.length === 1 ? stopped[0] : null;

  const [title, say] = stopped.length
    ? [w.stopped(stopped.length), only ? <><b className="block font-semibold">{only.title}{only.who ? ` · ${only.who}` : ""} · {only.fund} · {formatPHP(only.amount)}</b><span className="mt-1 block">{only.detail}</span></> : w.stoppedSay]
    : checks.length
      ? [w.differ(checks.length), w.differSay]
      : moving.length
        ? [w.moving(moving.length), w.movingSay]
        : rows.length
          ? [w.done, w.doneSay]
          : [w.empty, w.emptySay];

  // the stopped ones sit beside the solid card, so Retry is at the top; the workbooks then move down
  const stoppedList = (some: QueueRow[]) => (
    <ul className="grid gap-2">
      {some.map((row) => (
        <li key={row.id} className="flex min-w-0 flex-col gap-2.5 rounded-2xl bg-late-soft p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{row.title}{row.who ? ` · ${row.who}` : ""}</p>
              <p className="text-[13px] text-muted-foreground">{row.fund} · {formatDateTime(row.updatedAt)}</p>
            </div>
            <span className="font-bold tabular-nums">{formatPHP(row.amount)}</span>
          </div>
          <p className="text-sm leading-snug text-late [overflow-wrap:anywhere]">{row.detail}</p>
          <div className="flex flex-wrap gap-2">
            <RetryButton id={row.id} className="h-12 flex-1 basis-28 px-6 text-[15px] font-bold" />
            <OpenRecord row={row} w={w} className="h-12 flex-1" />
          </div>
        </li>
      ))}
    </ul>
  );
  const attention = (
    <GlanceCard icon={TriangleAlert} title={w.attention} hint={w.attentionHint} width="side">
      {stoppedList(stopped.slice(0, 2))}
      {stopped.length > 2 ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-text">{w.showMore(stopped.length - 2)}</summary>
          <div className="mt-1">{stoppedList(stopped.slice(2))}</div>
        </details>
      ) : null}
    </GlanceCard>
  );
  const booksCard = (
    <GlanceCard icon={Table2} title={w.books} hint={w.booksHint} width={stopped.length > 1 ? "all" : "side"}>
      {health.length ? (
        <ul className={cn("grid gap-2", stopped.length > 1 && "lg:grid-cols-2")}>
          {health.map((item) => (
            <li key={item.workbook} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-2xl bg-background px-3.5 py-3">
              <span className="min-w-0 flex-1 basis-36">
                <span className="block text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{item.workbook || "—"}</span>
                <span className="block text-[13px] leading-snug text-muted-foreground">{item.lastWritten ? w.lastWritten(formatDateTime(item.lastWritten)) : w.neverWritten}</span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {item.attention ? <Pill tone="late">{w.chips.attention(item.attention)}</Pill> : null}
                {item.sending ? <Pill tone="wait">{w.chips.sending(item.sending)}</Pill> : null}
                {item.waiting ? <Pill tone="none">{w.chips.waiting(item.waiting)}</Pill> : null}
                {item.attention + item.sending + item.waiting === 0 ? <Pill tone="good">{w.clear}</Pill> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : <Nothing>{w.booksNone}</Nothing>}
    </GlanceCard>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title={w.title}
        description={w.description}
        actions={
          user.role === "admin" ? (
            <div className={topButtons}>
              <Button variant="outline" nativeButton={false} render={<Link href="/admin/sheets" />}><Settings2 />{w.assignments}</Button>
            </div>
          ) : undefined
        }
      />
      <AutoRefresh active={moving.length > 0} />

      <GlanceGrid early>
        <HeroCard
          width="main"
          ring={{ percent: rows.length ? (written.length / rows.length) * 100 : 0, big: rows.length ? `${written.length}/${rows.length}` : "0", small: w.ring }}
          title={title}
          say={say}
          chips={[...(stopped.length > 1 ? [w.chips.attention(stopped.length)] : []), ...(sending ? [w.chips.sending(sending)] : []), ...(moving.length > sending ? [w.chips.waiting(moving.length - sending)] : [])]}
        >
          {only ? (
            <>
              <RetryButton id={only.id} className={cn(mainButton, onHero)} />
              <OpenRecord row={only} w={w} className="h-13 border-white/45 bg-transparent px-5 text-[15px] text-white hover:bg-white/15 hover:text-white focus-visible:ring-white/60 max-sm:w-full dark:border-white/45 dark:bg-transparent dark:hover:bg-white/15" />
            </>
          ) : !stopped.length && checks.length ? (
            <Button className={cn(mainButton, onHero)} nativeButton={false} render={<a href="#checks" />}>{w.stoppedSee}</Button>
          ) : null}
        </HeroCard>
        {stopped.length > 1 ? attention : booksCard}
      </GlanceGrid>

      {checks.length ? (
        <section id="checks" className="scroll-mt-20">
          <GlanceCard icon={TriangleAlert} title={w.checks} hint={w.checksHint} width="all">
            <ul className="grid gap-2">
              {checks.map((check) => (
                <li key={check.id} className="rounded-2xl bg-wait-soft px-3.5 py-3 text-[15px] leading-snug text-wait [overflow-wrap:anywhere]">
                  {check.workbook ? <b className="block text-[13px] font-bold">{check.workbook}</b> : null}
                  <span>{check.summary}</span>
                </li>
              ))}
            </ul>
          </GlanceCard>
        </section>
      ) : null}

      {moving.length ? (
        <GlanceCard icon={Send} title={w.way} hint={w.wayHint} width="all">
          <Lines>{moving.map((row) => <QueueLine key={row.id} row={row} w={w} />)}</Lines>
        </GlanceCard>
      ) : null}

      {stopped.length > 1 ? booksCard : null}

      <GlanceCard icon={ListOrdered} title={w.written} hint={w.writtenHint} width="all">
        {written.length ? <Lines>{written.slice(0, SHOWN).map((row) => <QueueLine key={row.id} row={row} w={w} />)}</Lines> : <Nothing>{w.writtenNone}</Nothing>}
        {written.length > SHOWN ? (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand-text">{w.showOlder(written.length - SHOWN)}</summary>
            <div className="mt-1"><Lines>{written.slice(SHOWN).map((row) => <QueueLine key={row.id} row={row} w={w} />)}</Lines></div>
          </details>
        ) : null}
      </GlanceCard>

      <HowItWorks title={w.how}>
        <ul className="space-y-2.5">{w.howSteps.map(([name, text]) => <li key={name}><b className="font-semibold">{name}</b> {text}</li>)}</ul>
      </HowItWorks>
    </div>
  );
}
