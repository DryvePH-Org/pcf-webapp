import { ChartColumn, Clock, History, TriangleAlert } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "@/components/shared/link";

import { CashLine, Face, GlanceCard, Lines, MonthBars, Nothing, Pill, type GlanceWidth } from "@/components/shared/glance";
import { Skeleton } from "@/components/ui/skeleton";
import type { Messages } from "@/i18n";
import { auditDid, auditEvents, auditHref, auditSubject, type AuditRow } from "@/lib/audit";
import { loadAuditNames } from "@/lib/audit-names";
import { advanceHref } from "@/lib/advances";
import { loadAdvances } from "@/lib/advances-data";
import { formatPHPBig } from "@/lib/money";
import { ageLabel } from "@/lib/monitor";
import { CHART_MONTHS, fullMonth, lastMonths, shortMonth } from "@/lib/my-charts";
import type { Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { timeAgo } from "@/lib/time-ago";
import type { WorkflowDatabase } from "@/lib/workflow";
import { cn } from "@/lib/utils";

// The cards of the Home page that fill in after the first ones: each reads its own list, and one that fails is left out.

export const CardSkeleton = ({ className }: { className?: string }) => <Skeleton className={cn("h-56 rounded-[1.25rem]", className)} aria-hidden />;

const SHOWN = 4;

/** The late ones of the Cash advances page, the longest waiting first. */
export const loadLateReceipts = async () => (await loadAdvances()).rows.filter((row) => row.hoursLeft !== null && row.hoursLeft <= 0).sort((a, b) => a.hoursLeft! - b.hoursLeft!);

export async function LateReceipts({ late, role, now, width = "five", h }: { width?: GlanceWidth; late: ReturnType<typeof loadLateReceipts>; role: Role; now: Date; h: Messages["home"] }) {
  const rows = await late.catch(() => null);
  if (!rows) return null;
  return (
    <GlanceCard icon={Clock} title={h.lateTitle} hint={h.lateHint} width={width} value={String(rows.length)} unit={h.people(rows.length)}>
      {rows.length ? (
        <>
          <Lines>
            {rows.slice(0, SHOWN).map((row) => (
              <CashLine key={row.key} href={advanceHref(row, role)} face={row.person} title={row.what} note={`${row.person} · ${row.ref}`} amount={formatPHPBig(row.amount)} pill={<Pill tone="late"><TriangleAlert className="size-3.5" aria-hidden />{h.lateBy(ageLabel(new Date(now.getTime() + row.hoursLeft! * 3_600_000).toISOString(), now))}</Pill>} />
            ))}
          </Lines>
          {rows.length > SHOWN ? <Link href="/advances?show=late" className="tap-link block text-center text-sm font-semibold text-brand-text underline-offset-4 hover:underline">{h.andMore(rows.length - SHOWN)}</Link> : null}
        </>
      ) : (
        <Nothing>{h.nobodyLate}</Nothing>
      )}
    </GlanceCard>
  );
}

const nextMonth = (key: string) => {
  const [year, month] = key.split("-").map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
};
// One question for each month, so no month is cut off by the limit on one answer.
export async function CashOutByMonth({ width = "seven", h }: { width?: GlanceWidth; h: Messages["home"] }) {
  const db = await createClient();
  const months = lastMonths(CHART_MONTHS);
  const results = await Promise.all(
    months.map((key) => db.from("vouchers").select("amount").gte("voucher_date", `${key}-01`).lt("voucher_date", nextMonth(key)).in("status", ["released", "approved", "rejected", "closed"]).not("released_at", "is", null)),
  );
  if (results.some((result) => result.error)) return null;
  const totals = results.map((result) => (result.data ?? []).reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) / 100);
  const compact = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 1 });
  const last = months.length - 1;
  return (
    <GlanceCard icon={ChartColumn} title={h.months} hint={h.monthsHint} width={width} value={compact.format(totals[last])} unit={h.inMonth(shortMonth(months[last]))}>
      <MonthBars bars={months.map((key, index) => ({ label: shortMonth(key), value: totals[index], text: compact.format(totals[index]) }))} />
      <table className="sr-only">
        <caption>{h.months}</caption>
        <tbody>{months.map((key, index) => <tr key={key}><th scope="row">{fullMonth(key)}</th><td>{formatPHPBig(totals[index])}</td></tr>)}</tbody>
      </table>
    </GlanceCard>
  );
}

/** The latest things people did, in the same words as the Audit trail. */
export async function LatestChanges({ h, w }: { h: Messages["home"]; w: Messages["audit"] }) {
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  // one press can save several rows, so more are read than are shown
  const log = await db.from("audit_log").select("id, entity_type, entity_id, action, actor_id, old_data, new_data, created_at").or("entity_type.neq.sheet_workbooks,actor_id.not.is.null").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(30);
  if (log.error) return null;
  const events = auditEvents((log.data ?? []) as AuditRow[]).slice(0, 5);
  const names = await loadAuditNames(db, events.map((event) => event.main)).catch(() => null);
  if (!names) return null;
  return (
    <GlanceCard icon={History} title={h.latest} hint={h.latestHint} width="five" link={{ href: "/audit", label: h.seeHistory }}>
      {events.length ? (
        <ul className="space-y-3">
          {events.map((event) => {
            const who = event.actor ? (names.people.get(event.actor) ?? w.formerUser) : w.app;
            const { what } = auditSubject(event.main, names, w);
            const href = auditHref(event.main);
            return (
              <li key={event.key} className="flex items-center gap-3 text-sm">
                <Face name={who} />
                <div className="min-w-0">
                  <p className="leading-snug font-semibold [overflow-wrap:anywhere]">{who} {auditDid(event.main, w)}</p>
                  <p className="text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                    {href ? <Link href={href} className="underline-offset-4 hover:underline">{what}</Link> : what}
                    {` · ${timeAgo(event.at)}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Nothing>{h.noHistory}</Nothing>
      )}
    </GlanceCard>
  );
}
