"use client";

import { ArrowUpRight, ChevronRight, CircleAlert, FileSpreadsheet } from "lucide-react";

import { Facts, Pill, type PillTone } from "@/components/shared/glance";
import { AutoRefresh } from "@/components/sheets/delivery-progress";
import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/client";
import { formatDateTime } from "@/lib/dates";
import { friendlyError } from "@/lib/grokbot/queue-view";
import { describeRows } from "@/lib/grokbot/report-summary";
import { formatPHP } from "@/lib/money";
import type { EncodingInfo, EncodingState } from "@/lib/sheets/encoding";

const TONE: Record<EncodingState, PillTone> = { waiting: "none", encoding: "wait", encoded: "good", attention: "late" };

// What Grokbot did to the sheet, in plain words: where, how much, and what to check.
export function EncodingReport({
  title,
  info,
  workbook,
  worksheet,
  sheetUrl,
  entries,
  kind,
  children,
}: {
  title?: string;
  info: EncodingInfo;
  workbook?: string;
  worksheet?: string;
  sheetUrl?: string;
  entries?: { particulars: string; amount: number; category: string }[];
  kind: "liquidation" | "marker";
  children?: React.ReactNode;
}) {
  const words = useMessages().sheets;
  const w = words.report;
  const [label, text] = w.states[info.state];
  const { summary } = info;
  const rows = describeRows(summary.sheetRows);
  const link = sheetUrl && sheetUrl.startsWith("https://docs.google.com/spreadsheets/d/")
    ? `${sheetUrl}${summary.sheetRows[0] ? `&range=B${summary.sheetRows[0]}` : ""}`
    : null;
  const encoded = info.state === "encoded";
  const facts: [string, React.ReactNode][] = encoded
    ? [
        ...(workbook ? [[w.workbook, `${workbook}${worksheet ? ` · ${worksheet}` : ""}`] as [string, string]] : []),
        [w.where, `${rows ? w.rows(rows.replace(/^rows? /, ""), summary.sheetRows.length === 1) : w.notReported}${summary.ranges.length ? ` (${summary.ranges.join(", ")})` : ""}`],
        [w.rowsWritten, summary.rowsWritten ?? w.notReported],
        ...(summary.before && summary.after ? [[w.balance, `${formatPHP(summary.before)} → ${formatPHP(summary.after)}`] as [string, string]] : []),
        ...(summary.auditRows ? [[w.audit, w.auditOn(summary.auditRows)] as [string, string]] : []),
        ...(summary.completedAt || info.updatedAt ? [[w.finished, formatDateTime(summary.completedAt ?? info.updatedAt!)] as [string, string]] : []),
      ]
    : [];

  return (
    <section aria-label={title ?? w.title} className="space-y-4 rounded-[1.25rem] bg-card p-4 shadow-[0_1px_2px_#0000000a] ring-1 ring-foreground/[0.03] sm:p-5.5 print:hidden dark:ring-foreground/10">
      <AutoRefresh active={info.state === "waiting" || info.state === "encoding"} />
      <div className="flex flex-wrap items-center gap-2.5">
        <span aria-hidden className="grid size-8.5 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand-text"><FileSpreadsheet className="size-4.5" /></span>
        <h2 className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{title ?? w.title}</h2>
        <Pill tone={TONE[info.state]}>{label}</Pill>
        <p className="w-full text-[15px] leading-snug text-muted-foreground">
          {encoded ? (kind === "marker" ? w.marker(summary.replenishmentNumber ? ` PCF REPLENISHMENT #${String(summary.replenishmentNumber).padStart(2, "0")}` : "") : w.liquidation) : text}
        </p>
      </div>

      {info.error ? (
        <p role="alert" className="flex items-start gap-2.5 rounded-2xl bg-late-soft px-3.5 py-3 text-[15px] leading-snug font-medium text-late">
          <CircleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{friendlyError(info.error, words.queue)}</span>
        </p>
      ) : null}
      {children}

      {facts.length ? <Facts facts={facts} /> : null}
      {encoded && link ? (
        <Button variant="outline" className="h-11" nativeButton={false} render={<a href={link} target="_blank" rel="noreferrer" />}>
          {w.open}
          <ArrowUpRight />
        </Button>
      ) : null}

      {summary.warnings.length > 0 ? (
        <div className="space-y-1 rounded-2xl bg-wait-soft px-3.5 py-3 text-sm text-wait">
          <p className="font-semibold">{w.notes}</p>
          <ul className="list-disc space-y-0.5 pl-5">{summary.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>
      ) : null}

      {entries && entries.length > 0 ? (
        <details className="group/entries">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            {encoded ? w.encoded : w.toEncode} ({entries.length})
            <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open/entries:rotate-90" />
          </summary>
          <ul className="mt-1 grid gap-2">
            {entries.map((entry, index) => (
              <li key={index} className="flex items-start justify-between gap-3 rounded-2xl bg-background px-3.5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-medium [overflow-wrap:anywhere]">{entry.particulars}</span>
                  <span className="block text-[13px] text-muted-foreground">{entry.category}</span>
                </span>
                <span className="font-bold whitespace-nowrap tabular-nums">{formatPHP(entry.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
