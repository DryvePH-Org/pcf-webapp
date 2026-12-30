import type { ReactNode } from "react";
import Link from "@/components/shared/link";
import { Check, ChevronRight, CircleCheck, CircleHelp, Clock, X, type LucideIcon } from "lucide-react";

import { formatPHP } from "@/lib/money";
import { cn } from "@/lib/utils";

// The pieces of a page that is understood in one glance: a card is one fact, with an icon, a short name, one line saying
// what it shows, a big number, and a small picture. Colors: the accent for amounts, amber for waiting, red for late.

/** The page's cards: twelve columns when there is room, two on a tablet, one on a phone. */
export function GlanceGrid({ early = false, children }: { /** twelve columns already on a small laptop; use with "main" and "side" */ early?: boolean; children: ReactNode }) {
  return (
    <div className="@container">
      <div className={cn("grid grid-cols-1 gap-3 @xl:grid-cols-2 @xl:gap-4 @5xl:grid-cols-12", early && "@4xl:grid-cols-12")}>{children}</div>
    </div>
  );
}

const WIDE = {
  third: "@5xl:col-span-4",
  five: "@xl:col-span-2 @5xl:col-span-5",
  half: "@5xl:col-span-6",
  /** halves already on a small laptop; use with "early" */
  split: "@4xl:col-span-6",
  seven: "@xl:col-span-2 @5xl:col-span-7",
  all: "col-span-full",
  main: "@xl:col-span-2 @4xl:col-span-7",
  side: "@xl:col-span-2 @4xl:col-span-5",
};
export type GlanceWidth = keyof typeof WIDE;

const more = "mt-auto rounded-full bg-muted px-4 py-2.5 text-center text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";

export function GlanceCard({ icon: Icon, title, hint, value, unit, width = "third", link, children }: {
  icon: LucideIcon;
  title: string;
  /** one short line: what the card shows */
  hint: string;
  value?: string;
  unit?: string;
  width?: GlanceWidth;
  /** a link to the full list */
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("flex min-w-0 flex-col gap-4 rounded-[1.25rem] bg-card p-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:px-5.5 sm:py-5 dark:ring-foreground/10", WIDE[width])}>
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="grid size-8.5 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand-text"><Icon className="size-4.5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] leading-snug font-semibold">{title}</h2>
          <p className="text-[13px] leading-snug text-muted-foreground">{hint}</p>
        </div>
        {value !== undefined ? (
          <p className="text-[26px] leading-none font-bold tracking-[-0.04em] whitespace-nowrap tabular-nums sm:text-[30px]">
            {value}
            {unit ? <span className="ml-1 text-sm font-semibold tracking-normal text-muted-foreground">{unit}</span> : null}
          </p>
        ) : null}
      </div>
      {children}
      {link ? <Link href={link.href} className={more}>{link.label}</Link> : null}
    </section>
  );
}

/** A ring that fills up to a share of 100, with a big word in the middle. */
export function Ring({ percent, big, small, onSolid = false, low = false, className = "size-26" }: {
  percent: number;
  big: string;
  small: string;
  /** white, for the solid card */
  onSolid?: boolean;
  low?: boolean;
  className?: string;
}) {
  const filled = Math.min(100, Math.max(0, percent));
  return (
    <div role="img" aria-label={`${big} ${small}`} className={cn("@container relative shrink-0", onSolid ? "text-white" : low ? "text-late" : "text-brand", className)}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r="52" fill="none" strokeWidth="13" className={onSolid ? "stroke-white/20" : "stroke-muted"} />
        {filled > 0 ? <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" strokeWidth="13" strokeLinecap="round" pathLength={100} strokeDasharray={`${filled} 100`} /> : null}
      </svg>
      <p aria-hidden className={cn("absolute inset-0 grid place-content-center text-center text-[24cqw] leading-none font-bold tracking-[-0.04em] tabular-nums", !onSolid && "text-foreground")}>
        {big}
        <span className="mt-1 text-[max(11px,10cqw)] font-semibold tracking-normal">{small}</span>
      </p>
    </div>
  );
}

/** The one solid card of a page: what matters most to this person, and the button for it. */
export function HeroCard({ ring, title, say, chips = [], width = "five", children }: {
  ring: { percent: number; big: string; small: string };
  title: string;
  say: ReactNode;
  chips?: string[];
  width?: GlanceWidth;
  /** buttons */
  children?: ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("min-w-0 rounded-[1.25rem] bg-brand-strong p-5 text-white @container sm:p-7", WIDE[width])}>
      <div className="grid h-full grid-cols-1 content-center items-center gap-4 @2xs:grid-cols-[auto_minmax(0,1fr)] @sm:gap-x-6">
        <Ring onSolid {...ring} className={cn("size-28 @sm:size-34", children ? "@sm:row-span-2" : "")} />
        <div className={cn("min-w-0", children ? "@sm:self-end" : "")}>
          <h2 className="text-[22px] leading-tight font-bold tracking-[-0.03em] tabular-nums @sm:text-[25px]">{title}</h2>
          <div className="mt-1.5 text-[15px] leading-snug">{say}</div>
          {chips.length ? <ul className="mt-3.5 flex flex-wrap gap-2">{chips.map((chip) => <li key={chip} className="rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-[#121614] tabular-nums">{chip}</li>)}</ul> : null}
        </div>
        {children ? <div className="flex min-w-0 flex-wrap gap-2 @2xs:col-span-2 @sm:col-span-1 @sm:col-start-2 @sm:self-start">{children}</div> : null}
      </div>
    </section>
  );
}
/** A button or link on the solid card. */
export const onHero = "border-transparent bg-white text-[#121614] hover:bg-white/90 focus-visible:ring-white/60 dark:bg-white dark:hover:bg-white/90";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join("") || "?";
export const Face = ({ name }: { name: string }) => <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-text">{initials(name)}</span>;

export const rowClass = "flex w-full items-center gap-3 rounded-2xl bg-background p-3 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";

const PILL = { none: "bg-muted text-muted-foreground", wait: "bg-wait-soft text-wait", late: "bg-late-soft text-late", good: "bg-good-soft text-good" };
export type PillTone = keyof typeof PILL;
export const Pill = ({ tone, children }: { tone: PillTone; children: ReactNode }) => <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] leading-none font-bold whitespace-nowrap tabular-nums", PILL[tone])}>{children}</span>;

/** Things to do, each with how many wait. Those with nothing waiting stay in place, in grey. */
export function LinkRows({ rows }: { rows: { key: string; label: string; note: string; count: number; href: string; late?: boolean; quiet?: boolean }[] }) {
  return (
    <div className="@container">
    <ul className={cn("grid grid-cols-1 gap-2", rows.length > 5 && "@xl:grid-cols-2")}>
      {rows.map((row) => (
        <li key={row.key}>
          <Link href={row.href} className={cn(rowClass, "h-full")}>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-snug font-semibold">{row.label}</span>
              <span className="block text-[13px] leading-snug text-muted-foreground">{row.note}</span>
            </span>
            <Pill tone={row.count === 0 || row.quiet ? "none" : row.late ? "late" : "wait"}>{row.count}</Pill>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
    </div>
  );
}

/** One cash advance: whose it is, what it is for, the amount, and one pill saying where it is. On a phone the amount goes under. */
export function CashLine({ href, onOpen, face, title, note, amount, pill }: { href?: string; /** opens it on the page instead of going to another one */ onOpen?: () => void; face: string; title: string; note: string; amount?: string; pill: ReactNode }) {
  const look = cn(rowClass, "flex-wrap sm:flex-nowrap");
  const inside = (
    <>
        <Face name={face} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{title}</span>
          <span className="block text-[13px] leading-snug text-muted-foreground">{note}</span>
        </span>
        <span className="flex w-full flex-row-reverse flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-12 sm:w-auto sm:flex-col sm:items-end sm:justify-center sm:pl-0">
          {amount ? <span className="font-bold tabular-nums">{amount}</span> : null}
          {pill}
        </span>
    </>
  );
  return <li>{onOpen ? <button type="button" onClick={onOpen} className={look}>{inside}</button> : <Link href={href ?? "#"} className={look}>{inside}</Link>}</li>;
}
export const Lines = ({ children }: { children: ReactNode }) => <ul className="grid grid-cols-1 gap-2">{children}</ul>;

const PART = ["bg-brand-strong dark:bg-brand-text", "bg-brand/50", "bg-[#d99a2b]", "bg-foreground/30"];
/** The parts of one amount, with a key that carries the numbers. */
export function SplitBar({ parts }: { parts: { label: string; value: number; text: string }[] }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-3">
      <div aria-hidden className="flex h-4 gap-0.5">
        {parts.map((part, index) => (part.value > 0 ? <span key={part.label} className={cn("min-w-1.5 rounded-[4px]", PART[index])} style={{ flex: `${part.value} 1 0` }} /> : null))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
        {parts.map((part, index) => (
          <li key={part.label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2.5 rounded-[3px]", PART[index])} />
            {part.label} <b className="font-bold tabular-nums">{part.text}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One bar for each month, its number on top; the last month is darker. With more than six, a phone shows the last six. */
export function MonthBars({ bars, always = false }: { /** all of them on a phone too */ always?: boolean; bars: { label: string; value: number; text: string; /** opens that month */ href?: string; /** read out and shown on hover */ title?: string }[] }) {
  const most = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <ul className="flex min-h-44 flex-1 items-stretch gap-1.5 sm:gap-2.5">
      {bars.map((bar, index) => {
        const now = index === bars.length - 1;
        const look = "flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5 rounded-lg text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
        const inside = (
          <>
            <span className={cn("leading-none font-bold tabular-nums", !bar.value && "text-muted-foreground")}>{bar.text}</span>
            <span aria-hidden className={cn("w-full max-w-10 rounded-t-md rounded-b-xs", !bar.value ? "bg-border" : now ? "bg-brand-strong dark:bg-brand-text" : "bg-brand/40")} style={{ height: bar.value ? `${(bar.value / most) * 70}%` : 4 }} />
            <span className={cn("rounded-full font-semibold", now ? "bg-foreground px-2 text-background" : "text-muted-foreground")}>{bar.label}</span>
          </>
        );
        return (
          <li key={`${index}-${bar.label}`} className={cn("flex min-w-0 flex-1", !always && bars.length - index > 6 && "max-sm:hidden")}>
            {bar.href ? <Link href={bar.href} title={bar.title} aria-label={bar.title} className={cn(look, "hover:bg-accent")}>{inside}</Link> : <span className={look}>{inside}</span>}
          </li>
        );
      })}
    </ul>
  );
}

export function Nothing({ icon: Icon = CircleCheck, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <p className="grid flex-1 place-content-center justify-items-center gap-1.5 rounded-2xl bg-background p-6 text-center text-sm text-muted-foreground">
      <Icon className="size-6" aria-hidden />
      {children}
    </p>
  );
}

/** A closed line that opens when someone wants to see more. */
export function Fold({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint?: string; children: ReactNode }) {
  return (
    <details className="group rounded-[1.25rem] bg-card px-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:px-5.5 print:hidden dark:ring-foreground/10">
      <summary className="flex min-h-15 cursor-pointer list-none items-center gap-2.5 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="grid size-8.5 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand-text"><Icon className="size-4.5" /></span>
        <span className="min-w-0">
          <span className="block text-[15px] leading-snug">{title}</span>
          {hint ? <span className="block text-[13px] leading-snug font-normal text-muted-foreground">{hint}</span> : null}
        </span>
        <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      <div className="pt-1 pb-5">{children}</div>
    </details>
  );
}

/** The foot of a page: a proper explanation, closed until someone wants it. */
export const HowItWorks = ({ title, children }: { title: string; children: ReactNode }) => (
  <Fold icon={CircleHelp} title={title}>
    <div className="max-w-[70ch] space-y-3 text-[15px] leading-relaxed">{children}</div>
  </Fold>
);
/** The one thing to do now: large, and the full width of a phone. */
export const mainButton = "h-auto min-h-13 max-w-full gap-2 px-6 py-2 text-center text-base font-bold whitespace-normal shadow-md pointer-coarse:min-h-13 max-sm:w-full [&_svg:not([class*='size-'])]:size-5";
/** The other choices beside it; on a phone two share a line. */
export const sideButton = "h-12 px-5 text-[15px] max-sm:flex-1";
/** A second button on the solid card. */
export const onHeroQuiet = "border-white/45 bg-transparent text-white hover:bg-white/15 hover:text-white focus-visible:ring-white/60 dark:border-white/45 dark:bg-transparent dark:hover:bg-white/15";

/** What to do now, in one short sentence with its buttons. Solid when it is this person's turn. */
export function TurnCard({ title, body, mine, bad = false, wide = false, aside, children }: { title: string; body?: ReactNode; mine: boolean; bad?: boolean; wide?: boolean; /** a ring */ aside?: ReactNode; children?: ReactNode }) {
  return (
    <section
      role={bad ? "alert" : "status"}
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-[1.25rem] p-5 @xl:col-span-2 sm:p-6",
        wide ? "@4xl:col-span-12" : "@4xl:col-span-5",
        mine ? "bg-brand-strong text-white" : bad ? "bg-late-soft text-late" : "bg-card shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] dark:ring-foreground/10",
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="text-[22px] leading-tight font-bold tracking-[-0.03em] text-balance tabular-nums [overflow-wrap:anywhere] sm:text-[24px]">{title}</h2>
          {body ? <div className={cn("text-[15px] leading-snug", !mine && !bad && "text-muted-foreground")}>{body}</div> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export type LineStep = { key: string; label: string; state: "done" | "now" | "stopped" | "later"; at?: string | null };
const shortDay = (value: string) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric" }).format(new Date(value));

/** Where something is: its steps from left to right, with the day of each one that is done. */
export function StepLine({ label, steps, words }: { label: string; steps: LineStep[]; words: Record<string, string> }) {
  return (
    <ol aria-label={label} className="flex rounded-[1.25rem] bg-card px-1 py-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:px-2 dark:ring-foreground/10">
      {steps.map((step, index) => {
        const { state } = step;
        return (
          <li
            key={step.key}
            aria-current={state === "now" ? "step" : undefined}
            className={cn(
              "relative grid min-w-0 flex-1 content-start justify-items-center gap-1.5 px-0.5 text-center text-[11.5px] leading-tight font-semibold sm:text-[13px]",
              state === "later" && "font-medium text-muted-foreground",
              index > 0 && "before:absolute before:top-[15px] before:right-[calc(50%+19px)] before:left-[calc(-50%+19px)] before:h-[3px] before:rounded-full before:bg-border",
              index > 0 && steps[index - 1].state === "done" && state !== "later" && "before:bg-brand-strong dark:before:bg-brand-text",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-8 place-items-center rounded-full",
                state === "done" && "bg-brand-strong text-white",
                state === "now" && "bg-wait-soft text-wait ring-3 ring-[#d99a2b]",
                state === "stopped" && "bg-late-soft text-late ring-3 ring-late",
                state === "later" && "bg-muted text-muted-foreground",
              )}
            >
              {state === "done" ? <Check className="size-4" /> : state === "now" ? <Clock className="size-4" /> : state === "stopped" ? <X className="size-4" /> : index + 1}
            </span>
            {/* the smallest phones have room for one name: the step it is at */}
            <span className={cn((state === "done" || state === "later") && "max-[359px]:sr-only")}>
              {step.label}
              <span className="sr-only"> {words[state]}</span>
            </span>
            {step.at ? <span className="hidden text-xs font-normal text-muted-foreground min-[480px]:block">{shortDay(step.at)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** A line at the top of a page: the way back on the left, small buttons on the right (icons on a phone). */
export const topButtons = "flex gap-1.5 [&_:is(button,a)]:h-9 [&_:is(button,a)]:px-3.5 [&_:is(button,a)]:text-[13px] max-sm:[&_:is(button,a)]:size-11 max-sm:[&_:is(button,a)]:gap-0 max-sm:[&_:is(button,a)]:p-0 max-sm:[&_:is(button,a)]:text-[0px] max-sm:[&_svg]:size-4.5!";

/** Amounts side by side, each with a bar: the longest is the largest. */
export function AmountBars({ rows, total }: { rows: { key: string; label: string; note?: string; amount: number; /** opens only this one */ href?: string; /** the second color */ second?: boolean }[]; total?: { label: string; amount: number } }) {
  const most = Math.max(1, ...rows.map((row) => row.amount));
  return (
    <div className="space-y-3">
      <ul className="grid gap-3">
        {rows.map((row) => {
          const inside = (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{row.label} {row.note ? <span className="text-[13px] font-normal whitespace-nowrap text-muted-foreground">{row.note}</span> : null}</span>
                <span className="shrink-0 font-bold tabular-nums">{formatPHP(row.amount)}</span>
              </span>
              <span aria-hidden className="mt-1.5 block h-2.5 overflow-hidden rounded-full bg-muted"><span className={cn("block h-full rounded-full", row.second ? "bg-[#d99a2b]" : "bg-brand")} style={{ width: `${Math.max(1, (Math.max(0, row.amount) / most) * 100)}%` }} /></span>
            </>
          );
          return <li key={row.key}>{row.href ? <Link href={row.href} className="-m-1.5 block rounded-xl p-1.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">{inside}</Link> : inside}</li>;
        })}
      </ul>
      {total ? <p className="flex justify-between gap-3 border-t pt-3 font-bold"><span>{total.label}</span><span className="tabular-nums">{formatPHP(total.amount)}</span></p> : null}
    </div>
  );
}

/** A line like CashLine that opens in place to show the rest. */
export function OpenLine({ face, title, note, amount, pill, open = false, children }: { face: string; title: string; note: ReactNode; amount?: string; pill?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <li>
      <details open={open} className="group/line rounded-2xl bg-background">
        <summary className={cn(rowClass, "cursor-pointer list-none flex-wrap sm:flex-nowrap [&::-webkit-details-marker]:hidden")}>
          <Face name={face} />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-3 text-[15px] leading-snug font-semibold [overflow-wrap:anywhere]">{title}</span>
            <span className="block text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{note}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open/line:rotate-90 sm:order-last" aria-hidden />
          {amount || pill ? (
            <span className={cn("flex w-full flex-row-reverse flex-wrap items-center gap-x-3 gap-y-1 pl-12 sm:w-auto sm:flex-col sm:items-end sm:justify-center sm:pl-0", amount ? "justify-between" : "justify-end")}>
              {amount ? <span className="font-bold tabular-nums">{amount}</span> : null}
              {pill}
            </span>
          ) : null}
        </summary>
        <div className="space-y-4 px-3 pt-2 pb-4 sm:pl-15">{children}</div>
      </details>
    </li>
  );
}

/** Short facts, each with its name. */
export const Facts = ({ facts }: { facts: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm lg:grid-cols-4">
    {facts.map(([name, value]) => (
      <div key={name} className="min-w-0">
        <dt className="text-[13px] text-muted-foreground">{name}</dt>
        <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
      </div>
    ))}
  </dl>
);
