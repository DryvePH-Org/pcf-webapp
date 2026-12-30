import Link from "@/components/shared/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bell, Mail } from "lucide-react";

import { NotificationLine } from "@/components/notifications/notification-line";
import { MarkAllReadButton } from "@/components/notifications/mark-all-read-button";
import { NotificationPreferencesForm } from "@/components/notifications/preferences-form";
import { PageHeader } from "@/components/layout/page-header";
import { GlanceCard, GlanceGrid, Lines, Nothing } from "@/components/shared/glance";
import { LoadingArea } from "@/components/shared/loading-area";
import { Button } from "@/components/ui/button";
import { getMessages } from "@/i18n/server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate, todayInAppTz } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { WorkflowDatabase } from "@/lib/workflow";

const PAGE_SIZE = 30;
const dayOf = (value: string | number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value));
const timeOf = (value: string) => new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }).format(new Date(value));

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string; show?: string }> }) {
  const user = await requireUser("/notifications");
  const m = (await getMessages()).shell;
  const params = await searchParams;
  const parsed = Number(params.page);
  const page = Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, 1000) : 1;
  const onlyNew = params.show === "new";
  const db = (await createClient()) as unknown as SupabaseClient<WorkflowDatabase>;
  let query = db.from("notifications").select("*", { count: "exact" });
  if (onlyNew) query = query.is("read_at", null);
  const [list, unread, prefs] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    db.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    db.from("notification_preferences").select("email_actions, email_digest").eq("user_id", user.id).maybeSingle(),
  ]);
  if (list.error) throw new Error(list.error.message);
  const items = list.data ?? [];
  const total = list.count ?? 0;

  const fresh = unread.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const today = todayInAppTz();
  const yesterday = dayOf(Date.parse(`${today}T12:00:00+08:00`) - 86_400_000);
  const dayName = (day: string) => (day === today ? m.today : day === yesterday ? m.yesterday : formatDate(`${day}T12:00:00+08:00`));
  const days = [...Map.groupBy(items, (item) => dayOf(item.created_at))];
  const to = (next: { show?: boolean; page?: number }) => {
    const query = new URLSearchParams();
    if (next.show) query.set("show", "new");
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return `/notifications${query.size ? `?${query}` : ""}`;
  };
  const chips: [string, boolean][] = [[m.all, false], [m.onlyNew, true]];

  return (
    <div className="space-y-5">
      <PageHeader title={m.notifications} description={m.notificationsHint} actions={fresh > 0 ? <MarkAllReadButton /> : undefined} />
      <GlanceGrid early>
        <GlanceCard icon={Bell} title={m.listTitle} hint={fresh ? m.listHint : m.caughtUp} value={String(fresh)} unit={m.unreadUnit} width="main">
          {total || onlyNew ? (
            <ul aria-label={m.show} className="flex flex-wrap gap-2">
              {chips.map(([label, on]) => (
                <li key={label}>
                  <Link href={to({ show: on })} scroll={false} aria-current={onlyNew === on ? "true" : undefined} className={cn("inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11", onlyNew === on ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent")}>{label}</Link>
                </li>
              ))}
            </ul>
          ) : null}
          <LoadingArea className="space-y-4">
          {items.length === 0 ? <Nothing icon={Bell}><b className="text-foreground">{onlyNew ? m.caughtUp : m.nothingYet}</b>{onlyNew ? null : m.nothingYetHint}</Nothing> : null}
          {days.map(([day, lines]) => (
            <section key={day} aria-label={dayName(day)} className="space-y-2">
              <h3 className="text-[13px] font-semibold text-muted-foreground">{dayName(day)}</h3>
              <Lines>{lines.map((item) => <NotificationLine key={item.id} item={item} time={timeOf(item.created_at)} fresh={m.newPill} />)}</Lines>
            </section>
          ))}
          {pages > 1 ? (
            <nav aria-label={m.pageOf(page, pages)} className="flex items-center justify-between gap-2 text-sm">
              {page > 1 ? <Button variant="outline" className="h-11 px-5" nativeButton={false} render={<Link href={to({ show: onlyNew, page: page - 1 })} />}>{m.newer}</Button> : <span />}
              <span className="text-muted-foreground">{m.pageOf(page, pages)}</span>
              {page < pages ? <Button variant="outline" className="h-11 px-5" nativeButton={false} render={<Link href={to({ show: onlyNew, page: page + 1 })} />}>{m.older}</Button> : <span />}
            </nav>
          ) : null}
          </LoadingArea>
        </GlanceCard>
        <div className="min-w-0 @xl:col-span-2 @4xl:col-span-5">
          <GlanceCard icon={Mail} title={m.email} hint={m.emailHint} width="all">
            <NotificationPreferencesForm
              initial={{ emailActions: prefs.data?.email_actions ?? true, emailDigest: prefs.data?.email_digest ?? true }}
              emailAvailable={process.env.NOTIFICATIONS_ENABLED === "true"}
            />
          </GlanceCard>
        </div>
      </GlanceGrid>
    </div>
  );
}
