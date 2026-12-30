import { BellRing, Mail } from "lucide-react";
import Link from "@/components/shared/link";

import { PageHeader } from "@/components/layout/page-header";
import { Facts, GlanceCard, GlanceGrid, HowItWorks, Lines, Nothing, OpenLine, Pill, SplitBar, TurnCard, type PillTone } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime, todayInAppTz } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const LIMIT = 100;
const STATUSES = ["sent", "skipped", "failed"] as const;
const TONE: Record<string, PillTone> = { sent: "good", failed: "late", skipped: "none" };
const dayOf = (value: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value));
const timeOf = (value: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(value));

export default async function AdminNotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser("/admin/notifications");
  const [params, messages, supabase] = await Promise.all([searchParams, getMessages(), createClient()]);
  const w = messages.settings.emails;
  const status = STATUSES.find((one) => one === params.status) ?? "";

  const today = todayInAppTz();
  const noon = Date.parse(`${today}T12:00:00+08:00`);
  const yesterday = dayOf(noon - 86_400_000);
  const since = `${dayOf(noon - 29 * 86_400_000)}T00:00:00+08:00`;
  let query = supabase.from("notification_log").select("id, event, recipient_email, subject, status, error, created_at");
  if (status) query = query.eq("status", status);
  const [log, ...counted] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(LIMIT),
    ...STATUSES.map((one) => supabase.from("notification_log").select("id", { count: "exact", head: true }).eq("status", one).gte("created_at", since)),
  ]);
  for (const result of [log, ...counted]) if (result.error) throw new Error(result.error.message);
  const rows = log.data ?? [];
  const counts = counted.map((result) => result.count ?? 0);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const failed = counts[STATUSES.indexOf("failed")];
  const on = process.env.NOTIFICATIONS_ENABLED === "true";
  const byDay = Map.groupBy(rows, (row) => dayOf(row.created_at));
  const dayName = (day: string) => (day === today ? w.today : day === yesterday ? w.yesterday : formatDate(`${day}T12:00:00+08:00`));
  const chips = [["", w.all], ...STATUSES.map((one) => [one, w.status[one]])];

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <GlanceGrid early>
        {!on ? (
          <TurnCard mine={false} wide title={w.off} body={w.offSay} />
        ) : failed ? (
          <TurnCard mine={false} bad wide title={w.failed(failed)} body={w.failedSay}>
            {status === "failed" ? null : <Button variant="outline" className="h-12 px-6 text-[15px] text-foreground sm:self-start" nativeButton={false} render={<Link href="/admin/notifications?status=failed" scroll={false} />}>{w.seeFailed}</Button>}
          </TurnCard>
        ) : null}
        {total ? (
          <GlanceCard icon={BellRing} title={w.month} hint={w.monthHint} value={total.toLocaleString("en-PH")} unit={w.unit} width="all">
            <SplitBar parts={STATUSES.map((one, index) => ({ label: w.status[one], value: counts[index], text: String(counts[index]) }))} />
          </GlanceCard>
        ) : null}
        <GlanceCard icon={Mail} title={w.list} hint={rows.length ? w.listHint(rows.length) : w.noneSay} width="all">
          {rows.length || status ? (
            <ul aria-label={w.filters} className="flex flex-wrap gap-2">
              {chips.map(([key, label]) => (
                <li key={key || "all"}>
                  <Link href={key ? `/admin/notifications?status=${key}` : "/admin/notifications"} scroll={false} aria-current={status === key ? "true" : undefined} className={cn("inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11", status === key ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent")}>{label}</Link>
                </li>
              ))}
            </ul>
          ) : null}
          <LoadingArea className="space-y-4">
          {rows.length === 0 ? <Nothing icon={Mail}>{status ? w.noMatch : <><b>{w.none}.</b> {w.noneSay}</>}</Nothing> : null}
          {[...byDay].map(([day, emails]) => (
            <section key={day} aria-label={dayName(day)} className="space-y-2">
              <h3 className="text-[13px] font-semibold text-muted-foreground">{dayName(day)}</h3>
              <Lines>
                {emails.map((row) => (
                  <OpenLine key={row.id} face={row.recipient_email.split(/[@._-]/).slice(0, 2).join(" ")} title={row.subject} note={`${row.recipient_email} · ${timeOf(row.created_at)}`} pill={<Pill tone={TONE[row.status] ?? "none"}>{w.status[row.status] ?? row.status}</Pill>}>
                    {row.error ? <p className="text-sm [overflow-wrap:anywhere]"><b>{w.why}:</b> <span className={row.status === "failed" ? "text-late" : undefined}>{w.reasons[row.error] ?? row.error}</span></p> : null}
                    <Facts facts={[[w.to, row.recipient_email], [w.when, formatDateTime(row.created_at)], [w.event, row.event]]} />
                  </OpenLine>
                ))}
              </Lines>
            </section>
          ))}
          </LoadingArea>
        </GlanceCard>
      </GlanceGrid>
      <HowItWorks title={w.how}>{w.rules.map(([name, say]) => <p key={name}><b>{name}</b> {say}</p>)}</HowItWorks>
    </div>
  );
}
