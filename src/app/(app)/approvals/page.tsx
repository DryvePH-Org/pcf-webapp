import type { SupabaseClient } from "@supabase/supabase-js";

import { ApprovalsBoard } from "@/components/approvals/approvals-board";
import { OverdrawQueue, type OverdrawItem } from "@/components/approvals/overdraw-queue";
import type { ApprovalItem, WaitingLine } from "@/components/approvals/types";
import { PageHeader } from "@/components/layout/page-header";
import { HowItWorks } from "@/components/shared/glance";
import type { Messages } from "@/i18n";
import { getMessages } from "@/i18n/server";
import { advanceHref } from "@/lib/advances";
import { loadAdvances } from "@/lib/advances-data";
import { approvalAmount, approvalKind, type ApprovalKind } from "@/lib/approvals";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { WorkflowDatabase } from "@/lib/workflow";

type Words = Messages["approvals"];
type Db = Awaited<ReturnType<typeof createClient>>;
const HOUR = 3_600_000;

export default async function ApprovalsPage() {
  const user = await requireUser("/approvals");
  const [supabase, messages] = await Promise.all([createClient(), getMessages()]);
  const w = messages.approvals;
  const now = new Date();

  const funds = await supabase.from("funds").select("id, name, per_txn_limit");
  if (funds.error) throw new Error(funds.error.message);
  const fundOf = new Map(funds.data.map((fund) => [fund.id, { name: fund.name, limit: Number(fund.per_txn_limit) }]));

  const [vouchers, book, replenishments, overdraws] = await Promise.all([
    loadVouchers(supabase, user.id, fundOf),
    loadAdvances(),
    loadReplenishments(supabase, fundOf, now, w),
    user.role === "admin" ? loadOverdraws(supabase, fundOf, w) : [],
  ]);

  const waited = (since: string) => {
    const hours = Math.floor((now.getTime() - new Date(since).getTime()) / HOUR);
    return { text: hours < 1 ? w.justNow : w.waited(w.time(hours)), late: false };
  };
  const advances = book.rows.flatMap((row): WaitingLine[] => {
    const kind = approvalKind(row);
    if (!kind) return [];
    const opensHere = kind === "largeVoucher" && vouchers.some((item) => item.id === row.voucherId);
    return [{
      key: row.key, kind, person: row.person, title: row.what, note: [row.person, row.fund, row.ref].filter(Boolean).join(" · "), amount: approvalAmount(row), since: row.since, pill: waited(row.since),
      ...(opensHere ? { voucherId: row.voucherId! } : { href: advanceHref(row, user.role) }),
    }];
  });
  const waiting = [...advances, ...replenishments].sort((a, b) => Number(b.pill.late) - Number(a.pill.late) || a.since.localeCompare(b.since));
  const kinds = [...new Set(waiting.map((line) => line.kind))] as ApprovalKind[];

  return (
    <div className="space-y-5">
      <PageHeader title={w.title} description={w.description} />
      <ApprovalsBoard waiting={waiting} vouchers={vouchers} extra={overdraws.length} chips={kinds.map((kind) => w.counts[kind](waiting.filter((line) => line.kind === kind).length))}>
        {overdraws.length ? <OverdrawQueue items={overdraws} /> : null}
      </ApprovalsBoard>
      <HowItWorks title={w.how}>
        <ul className="space-y-3">{w.howSteps.map(([name, text]) => <li key={name}><b className="font-semibold">{name}</b> {text}</li>)}</ul>
      </HowItWorks>
    </div>
  );
}

type Funds = Map<string, { name: string; limit: number }>;

/** The vouchers to approve before the cash is released, and the released ones to review, oldest first. */
async function loadVouchers(supabase: Db, userId: string, fundOf: Funds): Promise<ApprovalItem[]> {
  const [vouchers, categories] = await Promise.all([
    supabase
      .from("vouchers")
      .select("id, pcv_number, voucher_date, payee, particulars, amount, category_id, fund_id, receipt_path, no_receipt_reason, prepared_by, released_at, submitted_at, status")
      .in("status", ["submitted", "released"])
      .neq("prepared_by", userId)
      .order("created_at", { ascending: true }),
    supabase.from("categories").select("id, name"),
  ]);
  const error = vouchers.error ?? categories.error;
  if (error || !vouchers.data) throw new Error(error?.message);
  const preparers = [...new Set(vouchers.data.map((voucher) => voucher.prepared_by))];
  const paths = vouchers.data.flatMap((voucher) => (voucher.receipt_path ? [voucher.receipt_path] : []));
  const [people, signed] = await Promise.all([
    preparers.length ? supabase.from("profiles").select("id, full_name").in("id", preparers) : { data: [], error: null },
    paths.length ? supabase.storage.from("receipts").createSignedUrls(paths, 3600) : { data: [] },
  ]);
  if (people.error) throw new Error(people.error.message);
  const names = new Map((people.data ?? []).map((person) => [person.id, person.full_name]));
  const categoryNames = new Map((categories.data ?? []).map((category) => [category.id, category.name]));
  const urls = new Map((signed.data ?? []).map((file) => [file.path, file.signedUrl]));

  return vouchers.data
    .map((voucher): ApprovalItem => {
      const kind = voucher.status === "submitted" ? "pre" : "post";
      const since = (kind === "pre" ? voucher.submitted_at : voucher.released_at) ?? "";
      const fund = fundOf.get(voucher.fund_id);
      const amount = Number(voucher.amount);
      return {
        kind, since, id: voucher.id, key: `${voucher.id}:${voucher.status}:${since}`, ref: voucher.pcv_number, payee: voucher.payee, particulars: voucher.particulars, amount,
        limit: kind === "pre" && fund && amount > fund.limit ? fund.limit : null,
        category: categoryNames.get(voucher.category_id) ?? "—", fund: fund?.name ?? "—", preparedBy: names.get(voucher.prepared_by) ?? "—", date: voucher.voucher_date,
        receiptUrl: (voucher.receipt_path && urls.get(voucher.receipt_path)) || null, noReceiptReason: voucher.no_receipt_reason,
      };
    })
    .sort((a, b) => a.since.localeCompare(b.since));
}

/** The replenishments Accounting has passed: the approver has 24 hours for each. */
async function loadReplenishments(supabase: Db, fundOf: Funds, now: Date, w: Words): Promise<WaitingLine[]> {
  const db = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  const { data, error } = await db.from("replenishments").select("id, request_no, fund_id, total, requested_by, reviewed_at, created_at, approver_due_at").eq("status", "accounting_approved").order("created_at");
  if (error) throw new Error(error.message);
  if (!data.length) return [];
  const people = await supabase.from("profiles").select("id, full_name").in("id", [...new Set(data.flatMap((row) => (row.requested_by ? [row.requested_by] : [])))]);
  return data.map((row) => {
    const person = people.data?.find((one) => one.id === row.requested_by)?.full_name ?? "—";
    const fund = fundOf.get(row.fund_id)?.name ?? "—";
    const left = row.approver_due_at ? (new Date(row.approver_due_at).getTime() - now.getTime()) / HOUR : null;
    const since = row.reviewed_at ?? row.created_at;
    return {
      key: `p:${row.id}`, kind: "replenishment", person, title: fund, note: [person, row.request_no].join(" · "), amount: Number(row.total), since, href: `/replenishments/${row.id}`,
      pill: left === null
        ? { text: w.waited(w.time(Math.floor((now.getTime() - new Date(since).getTime()) / HOUR))), late: false }
        : left > 0 ? { text: w.dueIn(w.time(Math.floor(left))), late: false } : { text: w.overdue(w.time(Math.floor(-left))), late: true },
    };
  });
}

/** Payments waiting for an administrator because the fund does not have the cash, oldest first. */
async function loadOverdraws(supabase: Db, fundOf: Funds, w: Words): Promise<OverdrawItem[]> {
  const { data, error } = await supabase
    .from("overdraw_approvals")
    .select("id, kind, fund_id, voucher_id, liquidation_id, amount, cash_on_hand, requested_by, requested_at")
    .eq("status", "pending")
    .order("requested_at", { ascending: true });
  if (error) throw new Error(error.message);
  if (data.length === 0) return [];
  const voucherIds = data.flatMap((row) => (row.voucher_id ? [row.voucher_id] : []));
  const liquidationIds = data.flatMap((row) => (row.liquidation_id ? [row.liquidation_id] : []));
  const [vouchers, liquidations, people] = await Promise.all([
    voucherIds.length ? supabase.from("vouchers").select("id, pcv_number, payee").in("id", voucherIds) : { data: [] },
    liquidationIds.length ? supabase.from("liquidations").select("id, employee_name").in("id", liquidationIds) : { data: [] },
    supabase.from("profiles").select("id, full_name").in("id", [...new Set(data.map((row) => row.requested_by))]),
  ]);
  return data.map((row) => {
    const voucher = vouchers.data?.find((one) => one.id === row.voucher_id);
    const release = row.kind === "release";
    return {
      id: row.id,
      fund: fundOf.get(row.fund_id)?.name ?? "—",
      what: release ? w.below.voucher(voucher?.pcv_number ?? "", voucher?.payee ?? "—") : w.below.reimbursement(liquidations.data?.find((one) => one.id === row.liquidation_id)?.employee_name ?? "—"),
      href: release ? `/vouchers/${row.voucher_id}` : `/liquidations/${row.liquidation_id}`,
      amount: Number(row.amount),
      cash: Number(row.cash_on_hand),
      by: people.data?.find((one) => one.id === row.requested_by)?.full_name ?? "—",
      at: row.requested_at,
    };
  });
}
