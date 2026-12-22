import { OutstandingLiquidationNotice } from "@/components/liquidations/outstanding-notice";
import Link from "next/link";
import { Suspense } from "react";
import { Wallet } from "lucide-react";

import {
  BalanceCard,
  type BalanceFund,
} from "@/components/dashboard/balance-card";
import { MyCharts, MyChartsSkeleton } from "@/components/dashboard/my-charts";
import { MyWork } from "@/components/dashboard/my-work";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SettlementsBanner } from "@/components/settlements/settlements-banner";
import { loadMoneyTrails } from "@/lib/money-trail-load";
import type { MoneyTrail } from "@/lib/money-trail";
import { requireUser } from "@/lib/auth";
import {
  formatDate,
  formatMonth,
  monthStartInAppTz,
  todayInAppTz,
} from "@/lib/dates";
import { getMessages } from "@/i18n/server";
import { canPerform } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { isVoucherStatus } from "@/lib/voucher-status";

const SHOWN = 3;

function MoreCount({ total, href, label }: { total: number; href: string; label: string }) {
  if (total <= SHOWN) return null;
  return (
    <p className="mt-3 text-sm">
      <Link href={href} className="font-medium text-primary hover:underline">
        {label}
      </Link>
    </p>
  );
}

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");
  const messages = await getMessages();
  const m = messages.dashboard;
  const firstName = user.full_name.split(" ")[0] || user.full_name;
  const isAdmin = user.role === "admin";
  const seesCash = user.role === "custodian" || isAdmin;
  const canApprove = canPerform(user.role, "voucher.approve");
  const canAccounting = canPerform(user.role, "replenishment.review");
  // Accounting reviews submitted replenishments; the approver approves the ones Accounting passed (24-hour deadline).
  const replenishmentStages = [
    ...(canAccounting ? ["submitted" as const] : []),
    ...(canApprove ? ["accounting_approved" as const] : []),
  ];
  const monthStart = monthStartInAppTz();
  const today = todayInAppTz();

  const supabase = await createClient();

  let draftsQuery = supabase
    .from("vouchers")
    .select("id, pcv_number, payee, amount, voucher_date", { count: "exact" })
    .or("status.eq.draft,and(status.eq.approved,released_at.is.null)");
  if (!isAdmin) {
    draftsQuery = draftsQuery.eq("prepared_by", user.id);
  }

  const [
    balancesResult,
    fundsResult,
    profilesResult,
    draftsResult,
    flaggedResult,
    pendingResult,
    recentResult,
    replenishmentsResult,
    spendResult,
  ] = await Promise.all([
    seesCash || canAccounting
      ? supabase
          .from("fund_balance_v")
          .select(
            "fund_id, name, fund_amount, released_vouchers_total, expected_cash, is_low, advances_pending_liquidation, returns_due, reimbursements_due",
          )
          .order("name")
      : null,
    seesCash || canAccounting
      ? supabase.from("funds").select("id, name, is_active").order("name")
      : null,
    seesCash || canAccounting
      ? supabase.from("profiles").select("id, full_name")
      : null,
    seesCash
      ? draftsQuery
          .order("voucher_date", { ascending: true })
          .order("created_at", { ascending: true })
          .limit(5)
      : null,
    seesCash
      ? supabase
          .from("vouchers")
          .select(
            "id, pcv_number, payee, amount, reject_reason, voucher_date",
            { count: "exact" },
          )
          .eq("status", "rejected")
          .order("voucher_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5)
      : null,
    canApprove
      ? supabase
          .from("vouchers")
          .select("id, pcv_number, payee, amount, released_at, status", {
            count: "exact",
          })
          .in("status", ["submitted", "released"])
          .neq("prepared_by", user.id)
          .order("status", { ascending: true })
          .order("created_at", { ascending: true })
          .limit(5)
      : null,
    canApprove
      ? supabase
          .from("vouchers")
          .select(
            "id, pcv_number, payee, amount, status, approved_at, updated_at, reject_reason",
          )
          .in("status", ["approved", "rejected"])
          .order("updated_at", { ascending: false })
          .limit(5)
      : null,
    canAccounting || canApprove
      ? supabase
          .from("replenishments")
          .select("id, request_no, total, requested_by, fund_id, created_at", {
            count: "exact",
          })
          .in("status", replenishmentStages)
          .order("created_at", { ascending: true })
          .limit(5)
      : null,
    canAccounting
      ? supabase
          .from("vouchers")
          .select("amount")
          .gte("voucher_date", monthStart)
          .lte("voucher_date", today)
          .in("status", ["released", "approved", "rejected", "closed"])
          .not("released_at", "is", null)
      : null,
  ]);

  const error =
    balancesResult?.error ??
    fundsResult?.error ??
    profilesResult?.error ??
    draftsResult?.error ??
    flaggedResult?.error ??
    pendingResult?.error ??
    recentResult?.error ??
    replenishmentsResult?.error ??
    spendResult?.error;
  if (error) throw new Error(error.message);

  const funds = fundsResult?.data ?? [];
  const fundNames = new Map(funds.map((fund) => [fund.id, fund.name]));
  const activeFundIds = new Set(
    funds.filter((fund) => fund.is_active).map((fund) => fund.id),
  );
  const profileNames = new Map(
    (profilesResult?.data ?? []).map((profile) => [
      profile.id,
      profile.full_name,
    ]),
  );

  const balanceFunds: BalanceFund[] = (balancesResult?.data ?? []).flatMap(
    (balance) => {
      if (!balance.fund_id || !activeFundIds.has(balance.fund_id)) return [];
      return [
        {
          fund_id: balance.fund_id,
          name: balance.name ?? "Fund",
          fund_amount: Number(balance.fund_amount ?? 0),
          released_vouchers_total: Number(
            balance.released_vouchers_total ?? 0,
          ),
          expected_cash: Number(balance.expected_cash ?? 0),
          is_low: Boolean(balance.is_low),
          advances_pending_liquidation: Number(balance.advances_pending_liquidation ?? 0),
          returns_due: Number(balance.returns_due ?? 0),
          reimbursements_due: Number(balance.reimbursements_due ?? 0),
        },
      ];
    },
  );

  // Where each fund's money is and why the app and the sheet can differ. Never blocks the page.
  // not awaited: the cards show at once and the trail-based parts fill in when it is ready
  const trails = loadMoneyTrails(balanceFunds.map((fund) => ({ id: fund.fund_id, amount: fund.fund_amount }))).catch(() => new Map<string, MoneyTrail>());

  const drafts = draftsResult?.data ?? [];
  const draftCount = draftsResult?.count ?? drafts.length;

  const flagged = flaggedResult?.data ?? [];
  const flaggedCount = flaggedResult?.count ?? flagged.length;

  const pending = pendingResult?.data ?? [];
  const pendingCount = pendingResult?.count ?? pending.length;

  const recent = recentResult?.data ?? [];

  const replenishments = (replenishmentsResult?.data ?? []).map((repl) => ({
    ...repl,
    fund_name: fundNames.get(repl.fund_id) ?? "—",
    requested_by_name: repl.requested_by
      ? (profileNames.get(repl.requested_by) ?? "—")
      : "—",
  }));
  const replenishmentCount =
    replenishmentsResult?.count ?? replenishments.length;

  const monthSpend = (spendResult?.data ?? []).reduce(
    (total, voucher) => total + Number(voucher.amount),
    0,
  );
  const monthSpendCount = spendResult?.data?.length ?? 0;

  return (
    <div className="space-y-6">
      <SettlementsBanner />
      <OutstandingLiquidationNotice />
      <PageHeader
        title={m.welcome(firstName)}
        description={m.overview}
        actions={<Badge variant="secondary">{messages.common.roles[user.role]}</Badge>}
      />

      <MyWork userId={user.id} role={user.role} approvalCount={pendingCount} replenishmentCount={replenishmentCount} m={m} />

      {balanceFunds.length > 0 ? (
        <div className="grid gap-6 md:grid-cols-2">
          {balanceFunds.map((fund) => (
            <BalanceCard key={fund.fund_id} fund={fund} trail={trails.then((all) => all.get(fund.fund_id))} admin={user.role === "admin"} m={m} />
          ))}
        </div>
      ) : seesCash ? (
        <EmptyState
          icon={Wallet}
          title={user.role === "custodian" ? m.noFundCustodian : m.noFundAdmin}
          description={
            user.role === "custodian"
              ? m.noFundCustodianHint
              : m.noFundAdminHint
          }
        />
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        {seesCash ? (
          <Card>
            <CardHeader>
              <CardAction>
                <Badge>{draftCount}</Badge>
              </CardAction>
              <CardTitle>{m.draftsTitle}</CardTitle>
              <CardDescription>
                {m.draftsHint}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {drafts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {m.noDrafts}
                </p>
              ) : (
                <ul className="space-y-3">
                  {drafts.slice(0, SHOWN).map((voucher) => (
                    <li
                      key={voucher.id}
                      className="flex items-start justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/vouchers/${voucher.id}`}
                          className="font-medium hover:underline"
                        >
                          {voucher.pcv_number}
                        </Link>
                        <p className="truncate text-sm text-muted-foreground">
                          {voucher.payee} · {formatDate(voucher.voucher_date)}
                        </p>
                      </div>
                      <MoneyText
                        value={voucher.amount}
                        className="shrink-0 text-sm font-medium"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
            <CardFooter>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href="/vouchers?status=draft" />}
              >
                {m.viewDrafts}
              </Button>
            </CardFooter>
          </Card>
        ) : null}

        {canApprove ? (
          <Card>
            <CardHeader>
              <CardAction>
                <Badge>{pendingCount}</Badge>
              </CardAction>
              <CardTitle>{m.pendingTitle}</CardTitle>
              <CardDescription>
                {m.oldestFirst}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {pending.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {m.noPending}
                </p>
              ) : (
                <ul className="space-y-3">
                  {pending.slice(0, SHOWN).map((voucher) => (
                    <li
                      key={voucher.id}
                      className="flex items-start justify-between gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/vouchers/${voucher.id}`}
                          className="font-medium hover:underline"
                        >
                          {voucher.pcv_number}
                        </Link>
                        <p className="truncate text-sm text-muted-foreground">
                          {voucher.payee}
                          {voucher.status === "submitted"
                            ? m.needsApproval
                            : voucher.released_at
                              ? m.releasedOn(formatDate(voucher.released_at))
                              : ""}
                        </p>
                      </div>
                      <MoneyText
                        value={voucher.amount}
                        className="shrink-0 text-sm font-medium"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
            <CardFooter>
              <Button nativeButton={false} render={<Link href="/approvals" />}>
                {m.openQueue}
              </Button>
            </CardFooter>
          </Card>
        ) : null}

        {seesCash ? (
          <Card>
            <CardHeader>
              <CardAction>
                <Badge variant="destructive">{flaggedCount}</Badge>
              </CardAction>
              <CardTitle>{m.flaggedTitle}</CardTitle>
              <CardDescription>
                {m.flaggedHint}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {flagged.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {m.noFlagged}
                </p>
              ) : (
                <ul className="space-y-3">
                  {flagged.slice(0, SHOWN).map((voucher) => (
                    <li
                      key={voucher.id}
                      className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/vouchers/${voucher.id}`}
                          className="font-medium hover:underline"
                        >
                          {voucher.pcv_number}
                        </Link>
                        <MoneyText
                          value={voucher.amount}
                          className="text-sm font-medium"
                        />
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {voucher.payee} · {formatDate(voucher.voucher_date)}
                      </p>
                      {voucher.reject_reason ? (
                        <p className="text-sm text-destructive">
                          {voucher.reject_reason}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <MoreCount total={flaggedCount} href="/vouchers?status=rejected" label={m.viewAll(flaggedCount)} />
            </CardContent>
          </Card>
        ) : null}

        {canApprove ? (
          <Card>
            <CardHeader>
              <CardTitle>{m.recentTitle}</CardTitle>
              <CardDescription>
                {m.recentHint}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recent.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {m.noDecisions}
                </p>
              ) : (
                <ul className="space-y-3">
                  {recent.slice(0, SHOWN).map((voucher) => (
                    <li
                      key={voucher.id}
                      className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/vouchers/${voucher.id}`}
                          className="font-medium hover:underline"
                        >
                          {voucher.pcv_number}
                        </Link>
                        <StatusBadge
                          status={
                            isVoucherStatus(voucher.status)
                              ? voucher.status
                              : "approved"
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                        <span className="truncate">{voucher.payee}</span>
                        <MoneyText
                          value={voucher.amount}
                          className="shrink-0 text-sm font-medium text-foreground"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(voucher.approved_at ?? voucher.updated_at)}
                      </p>
                      {voucher.status === "rejected" &&
                      voucher.reject_reason ? (
                        <p className="text-sm text-destructive">
                          {voucher.reject_reason}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}

        {canAccounting || canApprove ? (
          <Card>
            <CardHeader>
              <CardAction>
                <Badge>{replenishmentCount}</Badge>
              </CardAction>
              <CardTitle>{canAccounting ? m.replToReview : m.replToApprove}</CardTitle>
              <CardDescription>
                {canAccounting && canApprove ? m.replWaitingBoth : canAccounting ? m.replWaitingAccounting : m.replWaitingApprover}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {replenishments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {m.noReplenishments}
                </p>
              ) : (
                <ul className="space-y-3">
                  {replenishments.slice(0, SHOWN).map((repl) => (
                    <li
                      key={repl.id}
                      className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/replenishments/${repl.id}`}
                          className="font-medium hover:underline"
                        >
                          {repl.request_no}
                        </Link>
                        <MoneyText
                          value={repl.total}
                          className="text-sm font-medium"
                        />
                      </div>
                      <p className="truncate text-sm text-muted-foreground">
                        {repl.fund_name} · {m.requestedBy}{" "}
                        {repl.requested_by_name}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <MoreCount total={replenishmentCount} href="/replenishments" label={m.viewAll(replenishmentCount)} />
            </CardContent>
          </Card>
        ) : null}

        {canAccounting ? (
          <Card>
            <CardHeader>
              <CardTitle>{m.advancesTitle}</CardTitle>
              <CardDescription>
                {m.cashOutIn(formatMonth(monthStart))}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              <p className="font-heading text-3xl font-semibold">
                <MoneyText value={monthSpend} />
              </p>
              <p className="text-sm text-muted-foreground">
                {m.vouchersOut(monthSpendCount)}
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Suspense fallback={<MyChartsSkeleton />}>
        <MyCharts m={m.charts} />
      </Suspense>
    </div>
  );
}
