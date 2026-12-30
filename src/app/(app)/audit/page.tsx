import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowLeft, ArrowRight, CalendarDays, Eye, History } from "lucide-react";
import Link from "@/components/shared/link";

import { AuditEventDetails } from "@/components/audit/audit-changes";
import { AuditFilterForm } from "@/components/audit/audit-filters";
import { PageHeader } from "@/components/layout/page-header";
import { GlanceCard, GlanceGrid, LinkRows, Lines, MonthBars, Nothing, OpenLine, Pill } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { Button } from "@/components/ui/button";
import { getLang, getMessages } from "@/i18n/server";
import { AUDIT_GROUPS, auditDid, auditEvents, auditSubject, type AuditRow } from "@/lib/audit";
import { loadAuditNames } from "@/lib/audit-names";
import { auditUrl, readAuditFilters, type AuditFilters } from "@/lib/audit-url";
import { requireUser } from "@/lib/auth";
import { formatDate, todayInAppTz } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

const PAGE_SIZE = 40;
const NO_FILTERS: AuditFilters = { group: "", did: "", who: "", from: "", to: "", page: 1 };
// lines that are written again each time a person saves a form: taking them out is not removing a record
const FORM_LINES = "(liquidation_items,liquidation_receipt_lines,replenishment_items)";

const dayBefore = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
const manila = (value: string, options: Intl.DateTimeFormatOptions, locale = "en-PH") => new Intl.DateTimeFormat(locale, { timeZone: "Asia/Manila", ...options }).format(new Date(value));
const dayOf = (value: string) => manila(value, {}, "en-CA");

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("/audit");
  const [params, messages, lang] = await Promise.all([searchParams, getMessages(), getLang()]);
  const w = messages.audit;
  const filters = readAuditFilters(params);
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;

  const find = (by: AuditFilters, count: boolean) => {
    let query = db.from("audit_log").select("id, entity_type, entity_id, action, actor_id, old_data, new_data, created_at", { count: "exact", head: count });
    if (by.group) query = query.in("entity_type", [...AUDIT_GROUPS[by.group]]);
    // the bot reads the sheets all day: that is only under Google Sheets
    else query = query.or("entity_type.neq.sheet_workbooks,actor_id.not.is.null");
    if (by.did === "created") query = query.eq("action", "insert");
    if (by.did === "changed") query = query.eq("action", "update");
    if (by.did === "status") query = query.eq("action", "status_change");
    if (by.did === "self") query = query.eq("action", "self_approval");
    if (by.did === "void") query = query.eq("entity_type", "vouchers").eq("action", "status_change").eq("new_data->>status", "void");
    if (by.did === "removed") query = query.in("action", ["delete", "DELETE", "user_removed"]).not("entity_type", "in", FORM_LINES);
    if (by.who) query = query.eq("actor_id", by.who);
    if (by.from) query = query.gte("created_at", `${by.from}T00:00:00+08:00`);
    if (by.to) query = query.lte("created_at", `${by.to}T23:59:59.999999+08:00`);
    return query;
  };
  const countOf = async (by: Partial<AuditFilters>) => {
    const result = await find({ ...NO_FILTERS, ...by }, true);
    if (result.error) throw new Error("Could not count the changes.");
    return result.count ?? 0;
  };

  const today = todayInAppTz();
  const week = [6, 5, 4, 3, 2, 1, 0].map((days) => dayBefore(today, days));
  const month = { from: dayBefore(today, 29), to: today };
  const offset = (filters.page - 1) * PAGE_SIZE;
  const [counts, self, voided, removed, first] = await Promise.all([
    Promise.all(week.map((day) => countOf({ from: day, to: day }))),
    countOf({ did: "self", ...month }),
    countOf({ did: "void", ...month }),
    countOf({ did: "removed", ...month }),
    find(filters, false).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + PAGE_SIZE - 1),
  ]);
  // a page past the last one: nothing there, not a broken page
  if (first.error && first.error.code !== "PGRST103") throw new Error(first.error.message);
  const rows = (first.data ?? []) as AuditRow[];
  const total = first.count ?? 0;
  const names = await loadAuditNames(db, rows);

  const locale = lang === "tl" ? "fil-PH" : "en-PH";
  const dayName = (day: string) => (day === today ? w.today : day === dayBefore(today, 1) ? w.yesterday : formatDate(`${day}T12:00:00+08:00`));
  const byDay = Map.groupBy(auditEvents(rows), (event) => dayOf(event.at));
  const filtered = Boolean(filters.group || filters.did || filters.who || filters.from || filters.to);
  const looks: [string, [string, string], number, AuditFilters["did"]][] = [["self", w.lookSelf, self, "self"], ["void", w.lookVoid, voided, "void"], ["removed", w.lookRemoved, removed, "removed"]];

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <GlanceGrid early>
        <GlanceCard icon={CalendarDays} title={w.week} hint={w.weekHint} value={counts.reduce((sum, count) => sum + count, 0).toLocaleString("en-PH")} unit={w.weekUnit} width="main">
          <MonthBars
            always
            bars={week.map((day, index) => ({
              label: manila(`${day}T12:00:00+08:00`, { weekday: "short" }, locale),
              value: counts[index],
              text: String(counts[index]),
              href: auditUrl(NO_FILTERS, { from: day, to: day }),
              title: w.dayOf(dayName(day), counts[index]),
            }))}
          />
        </GlanceCard>
        <GlanceCard icon={Eye} title={w.look} hint={w.lookHint} width="side">
          <LinkRows rows={looks.map(([key, [label, note], count, did]) => ({ key, label, note, count, href: auditUrl(NO_FILTERS, { did, ...month }) }))} />
        </GlanceCard>
      </GlanceGrid>

      <AuditFilterForm
        filters={filters}
        people={names.everyone}
        periods={[
          { key: "today", label: w.today, from: today, to: today },
          { key: "week", label: w.days(7), from: week[0], to: today },
          { key: "month", label: w.days(30), ...month },
        ]}
      />

      <LoadingArea>
      <GlanceGrid>
        <GlanceCard icon={History} title={w.list} hint={w.listHint} width="all">
          {rows.length === 0 ? (
            <Nothing icon={History}><b>{filtered || total ? w.noMatch : w.none}.</b> {filtered || total ? w.noMatchSay : w.noneSay}</Nothing>
          ) : (
            [...byDay].map(([day, events]) => (
              <section key={day} aria-label={dayName(day)} className="space-y-2">
                <h3 className="text-[13px] font-semibold text-muted-foreground">{dayName(day)}</h3>
                <Lines>
                  {events.map((event) => {
                    const who = event.actor ? (names.people.get(event.actor) ?? w.formerUser) : w.app;
                    const { what, amount } = auditSubject(event.main, names, w);
                    return (
                      <OpenLine
                        key={event.key}
                        face={who}
                        title={`${who} ${auditDid(event.main, w)}`}
                        note={[what, manila(event.at, { hour: "numeric", minute: "2-digit" })].join(" · ")}
                        amount={amount ?? undefined}
                        pill={event.rows.length > 1 ? <Pill tone="none">{w.more(event.rows.length - 1)}</Pill> : undefined}
                      >
                        <AuditEventDetails event={event} names={names} w={w} />
                      </OpenLine>
                    );
                  })}
                </Lines>
              </section>
            ))
          )}
          {!filtered ? <p className="text-[13px] leading-snug text-muted-foreground">{w.sheetsApart}</p> : null}
          {total > 0 ? (
            <nav aria-label={w.list} className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground tabular-nums">{rows.length ? w.range(offset + 1, offset + rows.length, total) : null}</p>
              <div className="flex gap-2">
                {filters.page > 1 ? <Button variant="outline" className="h-11 px-5" nativeButton={false} render={<Link href={auditUrl(filters, { page: filters.page - 1 })} />}><ArrowLeft />{w.newer}</Button> : null}
                {offset + rows.length < total && rows.length ? <Button variant="outline" className="h-11 px-5" nativeButton={false} render={<Link href={auditUrl(filters, { page: filters.page + 1 })} />}>{w.older}<ArrowRight /></Button> : null}
              </div>
            </nav>
          ) : null}
        </GlanceCard>
      </GlanceGrid>
      </LoadingArea>
    </div>
  );
}
