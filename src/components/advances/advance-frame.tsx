import type { ReactNode } from "react";
import { ArrowLeft, History, Images, ReceiptText, Scale } from "lucide-react";
import Link from "@/components/shared/link";

import { holderName, type Holders } from "@/components/advances/advance-line";
import { PageHeader } from "@/components/layout/page-header";
import { GlanceCard, GlanceGrid, onHero, Ring, StepLine, topButtons, TurnCard } from "@/components/shared/glance";
import { Button } from "@/components/ui/button";
import type { Messages } from "@/i18n";
import type { AdvanceStory } from "@/lib/advances-data";
import type { LogEntry, StoryStep } from "@/lib/advance-story";
import { differenceOf, type Advance } from "@/lib/advances";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPHPBig } from "@/lib/money";
import { LIQUIDATION_HOURS } from "@/lib/monitor";
import { cn } from "@/lib/utils";

// The frame around one cash advance. It is the same on its request, its voucher and its receipts: the name, where it is,
// what to do now, the money, and what happened. The paper itself goes in the middle. None of this prints: each paper
// keeps its own printed form.

type Words = Messages["advances"];
export type Paper = "request" | "voucher" | "liquidation";
export type Now = { title: string; body?: ReactNode; bad?: boolean };

const first = (name: string) => name.split(/\s+/)[0];

/** What to do now, in one short sentence and one line under it. A page with better words for its own step gives those instead. */
export function nowFor(row: Advance, holders: Holders, w: Words): Now {
  const n = w.now;
  const amount = formatPHPBig(row.amount);
  const who = first(row.person);
  const other = holderName(row, holders, w);
  const difference = differenceOf(row);
  if (row.flagged) return { title: n.flaggedTitle, body: n.flaggedBody, bad: true };
  switch (row.state) {
    case "asked":
    case "large":
      return row.mine ? { title: n.yesNo(who, amount) } : { title: n.waitFor(other) };
    case "ready":
      return row.mine ? { title: n.give(who, amount), body: n.giveBody } : { title: n.waitFor(other), body: n.waitGive };
    case "voucher_approval":
      return { title: row.mine ? n.yesNo(who, amount) : n.waitFor(other), body: n.voucherApproval };
    case "out":
    case "started":
    case "sent_back": {
      const left = row.hoursLeft ?? 0;
      if (row.own) return { title: row.state === "sent_back" ? w.toFix : n.send, body: left > 0 ? n.sendLeft(left) : n.sendLate };
      return { title: n.waitReceipts(who), body: left > 0 ? n.left(left) : n.late(w.age(-left)) };
    }
    case "check":
      return row.mine ? { title: n.checkTitle, body: n.checkBody } : { title: n.waitFor(other), body: w.steps.check[0] };
    case "take_back":
    case "unused": {
      const back = formatPHPBig(row.state === "unused" ? row.amount : difference);
      const why = row.state === "unused" ? n.unused : n.gotSpent(amount, formatPHPBig(row.spent ?? 0));
      return { title: row.own && !row.mine ? n.ownBack(back) : n.take(back), body: `${why} ${row.mine ? n.recordIt : ""}`.trim() };
    }
    case "pay":
      return { title: row.own && !row.mine ? n.ownPay(formatPHPBig(-difference)) : n.pay(who, formatPHPBig(-difference)), body: `${n.gotSpent(amount, formatPHPBig(row.spent ?? 0))} ${row.mine ? n.recordIt : ""}`.trim() };
    case "pay_approval":
      return { title: row.mine ? n.pay(who, formatPHPBig(-difference)) : n.waitFor(other), body: n.payApproval };
    case "done":
      return { title: n.done, body: n.doneBody };
    case "refilling":
      return { title: n.done, body: n.refilling };
    case "refilled":
      return { title: n.refilled, body: n.refilledBody };
    case "void":
      return { title: n.void, bad: true };
    default:
      return { title: w.states[row.state] ?? row.state, bad: row.state === "rejected" };
  }
}

const Steps = ({ steps, w }: { steps: StoryStep[]; w: Words }) => <StepLine label={w.progress} words={w.lineState} steps={steps.map((step) => ({ key: step.key, label: w.line[step.key], state: step.state, at: step.at }))} />;

function NowCard({ row, now, wide, w, children }: { row: Advance | null; now: Now; wide: boolean; w: Words; children?: ReactNode }) {
  const mine = Boolean(row?.mine);
  const left = row?.hoursLeft ?? null;
  return (
    <TurnCard
      {...now}
      mine={mine}
      wide={wide}
      aside={left !== null ? <Ring onSolid={mine} low={left <= 0} percent={left <= 0 ? 100 : (left / LIQUIDATION_HOURS) * 100} big={String(Math.abs(left))} small={left > 0 ? w.hoursLeft : w.hoursLate} className="size-22" /> : null}
    >
      {children}
    </TurnCard>
  );
}

function MoneyCard({ row, w }: { row: Advance; w: Words }) {
  const given = !["asked", "ready"].includes(row.where) && !["rejected", "cancelled", "void"].includes(row.state) && row.state !== "unused";
  const { spent } = row;
  const difference = differenceOf(row);
  const over = difference < 0;
  const settled = row.where === "done" || row.state === "refilled";
  const hint = !given ? w.notGiven : spent === null ? w.stillWaiting : difference === 0 ? w.exact : settled ? w.settledLine : over ? w.over : w.change;
  const figures = given
    ? [[w.given, formatPHPBig(row.amount)], [w.spent, spent === null ? "—" : formatPHPBig(spent)], [over ? w.extra : w.left, spent === null ? "—" : formatPHPBig(Math.abs(difference))]]
    : [[w.asked, formatPHPBig(row.amount)], [w.given, row.state === "unused" ? formatPHPBig(row.amount) : "₱0"]];
  return (
    <GlanceCard icon={Scale} title={w.money} hint={row.state === "unused" ? w.now.unused : hint} width="main">
      <dl className={cn("grid gap-3", figures.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {figures.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-muted-foreground">{label}</dt>
            <dd className="text-[clamp(17px,5.4vw,28px)] leading-tight font-bold tracking-[-0.04em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {given && spent !== null ? (
        <span aria-hidden className="block h-2.5 overflow-hidden rounded-full bg-muted">
          <span className={cn("block h-full rounded-full", over ? "bg-[#c8372d]" : "bg-brand")} style={{ width: `${row.amount > 0 ? Math.min(100, (spent / row.amount) * 100) : 100}%` }} />
        </span>
      ) : null}
    </GlanceCard>
  );
}

function PaidFor({ story, w }: { story: AdvanceStory; w: Words }) {
  const { items, papers, advance } = story;
  return (
    <GlanceCard icon={ReceiptText} title={w.paidFor} hint={w.paidForHint(items.length)} width="main" value={formatPHPBig(advance.spent ?? 0)} link={papers.liquidation ? { href: papers.liquidation, label: w.openReceipts } : undefined}>
      <ul className="grid gap-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-start justify-between gap-3 rounded-2xl bg-background p-3">
            <span className="min-w-0">
              <span className="block text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{item.particulars}</span>
              <span className="block text-[13px] text-muted-foreground">{[item.plate, item.photo ? "" : w.noReceipt].filter(Boolean).join(" · ")}</span>
            </span>
            <b className="tabular-nums">{formatPHPBig(item.amount)}</b>
          </li>
        ))}
      </ul>
    </GlanceCard>
  );
}

export function StoryLog({ log, w }: { log: LogEntry[]; w: Words }) {
  return (
    <ol className="grid">
      {log.map((entry, index) => (
        <li key={index} className={cn("relative pb-4 pl-6 last:pb-0", index < log.length - 1 && "before:absolute before:top-3 before:bottom-[-4px] before:left-[5px] before:w-0.5 before:bg-border")}>
          <span aria-hidden className={cn("absolute top-1.5 left-0 size-3 rounded-full", index === 0 ? "bg-brand" : "bg-border")} />
          <p className="text-[15px] leading-snug [overflow-wrap:anywhere] first-letter:uppercase">
            {entry.who ? <b className="font-semibold">{entry.who} </b> : null}
            {w.log[entry.key]}
            {entry.amount !== undefined ? <b className="font-semibold tabular-nums"> {formatPHPBig(entry.amount)}</b> : null}
          </p>
          {entry.note ? <p className="text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">“{entry.note}”</p> : null}
          {entry.at || entry.day ? <p className="text-[13px] text-muted-foreground tabular-nums">{entry.at ? formatDateTime(entry.at) : formatDate(entry.day!)}</p> : null}
        </li>
      ))}
    </ol>
  );
}

const cut = (text: string) => (text.length > 80 ? `${text.slice(0, 80).trimEnd()}…` : text);

export function AdvanceFrame({ story, here, holders, isRequester, w, buttons, now, act, filling = false, notes, top, history, below, children }: {
  /** null when the rest of the story could not be found: the paper alone is shown */
  story: AdvanceStory | null;
  here: { paper: Paper; title: string; line: string };
  holders: Holders;
  isRequester: boolean;
  w: Words;
  /** print, CSV */
  buttons?: ReactNode;
  /** better words for this step; left out, the frame finds its own */
  now?: Now | null;
  /** the buttons for it */
  act?: ReactNode;
  /** a form is open: the way to it stays short, so no money card, and the first card only if `now` is given */
  filling?: boolean;
  /** messages that have to be seen */
  notes?: ReactNode;
  /** a card right under what to do now */
  top?: ReactNode;
  /** more history, under the short one */
  history?: ReactNode;
  /** forms and reports that need the whole width */
  below?: ReactNode;
  /** the card of this paper: "main" beside the history, or "all" once the receipts take that place */
  children?: ReactNode;
}) {
  const row = story?.advance ?? null;
  const say = now ?? (filling ? null : row ? nowFor(row, holders, w) : { title: here.title });
  const papers = story ? (["request", "voucher", "liquidation"] as const).filter((paper) => story.papers[paper] || paper === here.paper) : [];
  const wide = below ? <div className="col-span-full min-w-0 space-y-4 empty:hidden">{below}</div> : null;
  const happened = story?.log.length ? (
    <GlanceCard icon={History} title={w.happened} hint={w.happenedHint} width={here.paper === "liquidation" ? "all" : "side"}>
      <StoryLog log={story.log} w={w} />
      {history}
    </GlanceCard>
  ) : null;
  return (
    <div className="space-y-4 print:hidden">
      <div className="space-y-2">
        {/* the small buttons share this line, so what to do now comes right under the name; on a phone they are icons */}
        <div className="flex items-center justify-between gap-3">
          <Link href="/advances" className="tap-link inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-brand-text underline-offset-4 hover:underline">
            <ArrowLeft className="size-4" aria-hidden />
            {isRequester ? w.backMine : w.back}
          </Link>
          <div className={topButtons}>{buttons}</div>
        </div>
        <PageHeader title={cut(row?.what ?? here.title)} description={here.line} />
      </div>
      {say || (row && !filling) ? (
        <GlanceGrid early>
          {say ? <NowCard row={row} now={say} wide={filling || !row} w={w}>{act}</NowCard> : null}
          {row && !filling ? <MoneyCard row={row} w={w} /> : null}
        </GlanceGrid>
      ) : null}
      {notes}
      {story ? <Steps steps={story.steps} w={w} /> : null}
      {papers.length > 1 ? (
        <nav aria-label={w.parts}>
          <ul className="flex flex-wrap gap-2">
            {papers.map((paper) => (
              <li key={paper}>
                <Link
                  href={story!.papers[paper] ?? "#"}
                  aria-current={paper === here.paper ? "page" : undefined}
                  className={cn("inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11", paper === here.paper ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent")}
                >
                  {w.part[paper]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <GlanceGrid early>
        {top}
        {here.paper === "liquidation" ? <>{children}{wide}{happened}</> : story?.items.length ? <><PaidFor story={story} w={w} />{happened}{children}{wide}</> : <>{children}{happened}{wide}</>}
      </GlanceGrid>
    </div>
  );
}

/** The button on the first card that opens the receipts. */
export const OpenReceipts = ({ href, label, solid }: { href: string; label: string; solid: boolean }) => (
  <div>
    <Button size="xl" className={cn("max-sm:w-full", solid && onHero)} nativeButton={false} render={<Link href={href} />}>
      <Images />
      {label}
    </Button>
  </div>
);
