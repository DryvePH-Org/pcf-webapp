import "server-only";

import type { Messages } from "@/i18n";
import { getCurrentUser } from "@/lib/auth";
import { daysAgoIso } from "@/lib/dates";
import {
  AGE_BUCKETS,
  ageBucket,
  averageBetween,
  CHART_MONTHS,
  DAY_MS,
  fullMonth,
  HOUR_MS,
  lastMonths,
  monthKey,
  shortMonth,
  sumByMonth,
  topWithOther,
  type ChartSpec,
  type MyCharts,
} from "@/lib/my-charts";
import { createClient } from "@/lib/supabase/server";
import type { VoucherStatus } from "@/lib/voucher-status";

type Db = Awaited<ReturnType<typeof createClient>>;

const LIMIT = 2000;

async function categoryNames(db: Db) {
  const { data } = await db.from("categories").select("id, name");
  return new Map((data ?? []).map((row) => [row.id, row.name]));
}

const columns = (title: string, description: string, unit: "money" | "count" | "hours", months: string[], values: number[]): ChartSpec => ({
  kind: "columns",
  title,
  description,
  unit,
  points: months.map((key, index) => ({ label: shortMonth(key), full: fullMonth(key), value: values[index] })),
});

// Spending by category from the lines of liquidations, which RLS has already limited to what this person may see.
type LiquidationWithLines = { liquidation_items: { amount: number; category_id: string }[] | null };
function categoryRows(liquidations: LiquidationWithLines[], names: Map<string, string>, other: string) {
  return otherIn(
    topWithOther(
      liquidations.flatMap((liquidation) => (liquidation.liquidation_items ?? []).map((item) => ({ label: names.get(item.category_id) ?? "Other", value: Number(item.amount) }))),
    ),
    other,
  );
}

// topWithOther names the folded tail "Other"; this shows it in the person's language.
function otherIn(rows: { label: string; value: number }[], other: string) {
  return rows.map((row) => (row.label === "Other" ? { ...row, label: other } : row));
}

// The charts under the dashboard cards. Each person sees only their own activity (and, for a custodian, the funds
// they run); the database's row rules do the limiting, the filters below narrow it to the person. The words come from the page.
export async function loadMyCharts(m: Messages["dashboard"]["charts"]): Promise<MyCharts | null> {
  const user = await getCurrentUser();
  if (!user || !["custodian", "approver", "requester"].includes(user.role)) return null;
  const db = await createClient();
  const months = lastMonths(CHART_MONTHS);
  const since = daysAgoIso(CHART_MONTHS * 31 + 1);
  const names = await categoryNames(db);
  const period = m.lastMonths(CHART_MONTHS);

  if (user.role === "requester") {
    const [requests, liquidations] = await Promise.all([
      db.from("budget_requests").select("amount, status, created_at, reviewed_at").eq("requester_id", user.id).gte("created_at", since).limit(LIMIT),
      db
        .from("liquidations")
        .select("amount_received, total_spent, status, created_at, reviewed_at, liquidation_items(amount, category_id)")
        .eq("owner_id", user.id)
        .neq("status", "draft")
        .gte("created_at", since)
        .limit(LIMIT),
    ]);
    if (requests.error || liquidations.error) throw new Error(m.couldNotLoad);
    const asked = requests.data ?? [];
    const filed = liquidations.data ?? [];
    const decided = asked.filter((row) => ["approved", "voucher_created", "rejected"].includes(row.status));
    const approved = decided.filter((row) => row.status !== "rejected");
    const outcome = (label: string, statuses: string[]) => ({ label, value: asked.filter((row) => statuses.includes(row.status)).length });
    return {
      heading: m.heading,
      description: m.onlyYou(period),
      kpis: [
        { label: m.budgetAskedFor, value: asked.reduce((sum, row) => sum + Number(row.amount), 0), unit: "money", hint: m.requests(asked.length) },
        { label: m.approved, value: decided.length ? Math.round((approved.length / decided.length) * 100) : null, unit: "percent", hint: m.ofDecided },
        { label: m.timeToAnswer, value: averageBetween(decided.map((row) => ({ from: row.created_at, to: row.reviewed_at })), DAY_MS), unit: "days", hint: m.onAverage },
        { label: m.spentAndFiled, value: filed.reduce((sum, row) => sum + Number(row.total_spent), 0), unit: "money", hint: m.liquidationsCount(filed.length) },
      ],
      charts: [
        columns(m.budgetYouAsked, m.perMonth, "money", months, sumByMonth(asked, months, (row) => row.created_at, (row) => Number(row.amount))),
        {
          kind: "bars",
          title: m.howRequestsEnded,
          description: m.numberOfRequests,
          unit: "count",
          rows: [outcome(m.approved, ["approved", "voucher_created"]), outcome(m.waitingDecision, ["submitted", "awaiting_approver"]), outcome(m.rejected, ["rejected"]), outcome(m.cancelled, ["cancelled"])],
          empty: m.noRequests,
        },
        {
          kind: "paired",
          title: m.receivedAndSpent,
          description: m.perMonthLiquidations,
          unit: "money",
          a: m.cashReceived,
          b: m.spent,
          points: months.map((key, index) => ({
            label: shortMonth(key),
            full: fullMonth(key),
            a: sumByMonth(filed, months, (row) => row.created_at, (row) => Number(row.amount_received))[index],
            b: sumByMonth(filed, months, (row) => row.created_at, (row) => Number(row.total_spent))[index],
          })),
        },
        { kind: "bars", title: m.whereYourSpending, description: m.byCategoryLiquidations, unit: "money", rows: categoryRows(filed, names, m.other), empty: m.noLiquidationsFiled },
      ],
    };
  }

  if (user.role === "custodian") {
    const [released, stages, reviewed, spending] = await Promise.all([
      db.from("vouchers").select("amount, released_at, prepared_by").not("released_at", "is", null).gte("released_at", since).limit(LIMIT),
      db.from("vouchers").select("status").gte("created_at", since).limit(LIMIT),
      db.from("liquidations").select("reviewed_at").eq("reviewed_by", user.id).gte("reviewed_at", since).limit(LIMIT),
      db.from("liquidations").select("status, liquidation_items(amount, category_id)").eq("status", "approved").gte("reviewed_at", since).limit(LIMIT),
    ]);
    if (released.error || stages.error || reviewed.error || spending.error) throw new Error(m.couldNotLoad);
    const cash = released.data ?? [];
    const thisMonth = months[months.length - 1];
    const releasedPerMonth = sumByMonth(cash, months, (row) => row.released_at, (row) => Number(row.amount));
    const reviewedPerMonth = sumByMonth(reviewed.data ?? [], months, (row) => row.reviewed_at, () => 1);
    const stageCount = (status: VoucherStatus) => ({ label: m.voucherStage[status], value: (stages.data ?? []).filter((row) => row.status === status).length });
    return {
      heading: m.heading,
      description: m.inYourFunds(period),
      kpis: [
        { label: m.releasedThisMonth, value: releasedPerMonth[releasedPerMonth.length - 1], unit: "money", hint: fullMonth(thisMonth) },
        { label: m.vouchersPrepared, value: cash.filter((row) => row.prepared_by === user.id).length, unit: "count", hint: m.releasedInPeriod },
        { label: m.liquidationsReviewed, value: reviewed.data?.length ?? 0, unit: "count", hint: m.inPeriod },
        { label: m.cashReleased, value: cash.reduce((sum, row) => sum + Number(row.amount), 0), unit: "money", hint: m.inPeriod },
      ],
      charts: [
        columns(m.cashReleased, m.perMonthAllVouchers, "money", months, releasedPerMonth),
        columns(m.liquidationsReviewed, m.perMonth, "count", months, reviewedPerMonth),
        { kind: "bars", title: m.whereMoneySpent, description: m.approvedByCategory, unit: "money", rows: categoryRows((spending.data ?? []) as LiquidationWithLines[], names, m.other), empty: m.noApprovedLiquidations },
        {
          kind: "bars",
          title: m.vouchersByStage,
          description: m.createdInPeriod,
          unit: "count",
          rows: (["draft", "submitted", "released", "approved", "closed", "rejected"] as VoucherStatus[]).map(stageCount),
          empty: m.noVouchers,
        },
      ],
    };
  }

  // approver
  const [approvedByMe, waiting, decidedRequests] = await Promise.all([
    db.from("vouchers").select("amount, category_id, submitted_at, approved_at").eq("approved_by", user.id).not("approved_at", "is", null).gte("approved_at", since).limit(LIMIT),
    db.from("vouchers").select("submitted_at, released_at, created_at").in("status", ["submitted", "released"]).neq("prepared_by", user.id).limit(LIMIT),
    db.from("budget_requests").select("status, reviewed_at").eq("reviewed_by", user.id).gte("reviewed_at", since).limit(LIMIT),
  ]);
  if (approvedByMe.error || waiting.error || decidedRequests.error) throw new Error(m.couldNotLoad);
  const approvals = approvedByMe.data ?? [];
  const perMonthCount = sumByMonth(approvals, months, (row) => row.approved_at, () => 1);
  const queue = waiting.data ?? [];
  const age = new Map<string, number>(AGE_BUCKETS.map((label) => [label, 0]));
  for (const row of queue) {
    const waitingSince = row.submitted_at ?? row.released_at ?? row.created_at;
    const bucket = ageBucket(Math.floor((Date.now() - Date.parse(waitingSince)) / DAY_MS));
    age.set(bucket, (age.get(bucket) ?? 0) + 1);
  }
  const requestRows = decidedRequests.data ?? [];
  const hoursToApprove = months.map(
    (key) => averageBetween(approvals.filter((row) => row.approved_at && monthKey(row.approved_at) === key).map((row) => ({ from: row.submitted_at, to: row.approved_at })), HOUR_MS) ?? 0,
  );
  return {
    heading: m.heading,
    description: m.onlyYou(period),
    kpis: [
      { label: m.vouchersApproved, value: approvals.length, unit: "count", hint: m.inPeriod },
      { label: m.amountApproved, value: approvals.reduce((sum, row) => sum + Number(row.amount), 0), unit: "money", hint: m.inPeriod },
      { label: m.timeToApprove, value: averageBetween(approvals.map((row) => ({ from: row.submitted_at, to: row.approved_at })), HOUR_MS), unit: "hours", hint: m.onAverageLarge },
      { label: m.waitingForYou, value: queue.length, unit: "count", hint: m.vouchersNow },
    ],
    charts: [
      columns(m.vouchersApproved, m.perMonth, "count", months, perMonthCount),
      columns(m.amountYouApproved, m.perMonth, "money", months, sumByMonth(approvals, months, (row) => row.approved_at, (row) => Number(row.amount))),
      columns(m.timeToApprove, m.hoursToApproval, "hours", months, hoursToApprove),
      { kind: "bars", title: m.waitingByAge, description: m.stillToApprove, unit: "count", rows: AGE_BUCKETS.map((label) => ({ label: m.ages[label] ?? label, value: age.get(label) ?? 0 })), empty: m.nothingWaiting },
      { kind: "bars", title: m.whereApprovedWent, description: m.byCategory, unit: "money", rows: otherIn(topWithOther(approvals.map((row) => ({ label: names.get(row.category_id) ?? "Other", value: Number(row.amount) }))), m.other), empty: m.noApprovals },
      {
        kind: "bars",
        title: m.requestsDecided,
        description: m.numberOfRequests,
        unit: "count",
        rows: [
          { label: m.approved, value: requestRows.filter((row) => row.status !== "rejected").length },
          { label: m.rejected, value: requestRows.filter((row) => row.status === "rejected").length },
        ],
        empty: m.noDecisions,
      },
    ],
  };
}
