import { AdvanceFrame, type Now } from "@/components/advances/advance-frame";
import { NextAct } from "@/components/advances/next-act";
import { FileForPanel, loadFiling } from "@/components/liquidations/file-for-panel";
import { GlanceCard } from "@/components/shared/glance";
import { getMessages } from "@/i18n/server";
import { loadAdvanceStory, loadHolders } from "@/lib/advances-data";
import { formatPHPBig } from "@/lib/money";
import { CancelAdvancePanel } from "@/components/vouchers/cancel-advance-panel";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkflowDatabase } from "@/lib/workflow";
import { notFound } from "next/navigation";
import { ReceiptText } from "lucide-react";

import { AuditChanges } from "@/components/audit/audit-changes";
import { PrintButton } from "@/components/layout/print-button";
import { MoneyText } from "@/components/shared/money-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { ReceiptViewer } from "@/components/vouchers/receipt-viewer";
import { VoucherActions } from "@/components/vouchers/voucher-actions";
import { VoucherPrint } from "@/components/vouchers/voucher-print";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { auditDid, type AuditRow } from "@/lib/audit";
import { loadAuditNames } from "@/lib/audit-names";
import { requireUser } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { ask } from "@/lib/together";
import {
  isVoucherStatus,
  type VoucherStatus,
} from "@/lib/voucher-status";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function VoucherDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidPattern.test(id)) {
    await requireUser("/vouchers");
    notFound();
  }
  const supabase = await createClient();
  const workflow = supabase as unknown as SupabaseClient<WorkflowDatabase>;
  // Asked while the person is checked; the database answers with their own access, and nothing is shown before the check.
  const asked = ask(supabase.from("vouchers").select("*").eq("id", id).maybeSingle());
  const user = await requireUser("/vouchers");
  const { data: voucher, error } = await asked;

  if (error) throw new Error(error.message);
  if (!voucher) notFound();

  // Cancelling an advance that was never used (and recording its cash coming back).
  const manilaDay = (value: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(value));
  const advanceAsked = voucher.released_at ? ask(workflow.rpc("advance_cancellation_state", { p_voucher: voucher.id })) : null;

  // Whether an approver must still approve this voucher: not when an approver cleared its budget request.
  const needsApprovalAsked = ask(workflow.rpc("voucher_needs_pre_approval", { p_voucher: voucher.id }));
  const linkTo = async (path: string | null) => (path ? ((await supabase.storage.from("receipts").createSignedUrl(path, 3600)).data?.signedUrl ?? null) : null);
  const receiptAsked = ask(linkTo(voucher.receipt_path));
  const paperAsked = ask(linkTo(voucher.paper_voucher_path));
  const storyAsked = ask(loadAdvanceStory({ voucherId: voucher.id }));
  const holdersAsked = ask(loadHolders());
  const filingAsked = ask(loadFiling(voucher.id, user.id));
  const canSeeHistory = user.role === "admin" || user.role === "accounting";
  const historyAsked = ask(canSeeHistory ? loadHistory(supabase, voucher.id) : Promise.resolve(null));
  const profileIds = [
    voucher.prepared_by,
    ...(voucher.approved_by ? [voucher.approved_by] : []),
  ];

  const [categoryResult, itemsResult, fundResult, profileResult] = await Promise.all([
    supabase.from("categories").select("id, name"),
    supabase
      .from("voucher_items")
      .select("position, particulars, amount, category_id")
      .eq("voucher_id", voucher.id)
      .order("position", { ascending: true }),
    supabase
      .from("funds")
      .select("name, approval_threshold, per_txn_limit")
      .eq("id", voucher.fund_id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", profileIds),
  ]);

  if (categoryResult.error) throw new Error(categoryResult.error.message);
  if (itemsResult.error) throw new Error(itemsResult.error.message);
  if (fundResult.error) throw new Error(fundResult.error.message);
  if (profileResult.error) throw new Error(profileResult.error.message);

  const names = new Map(
    profileResult.data.map((profile) => [profile.id, profile.full_name]),
  );
  const preparedByName = names.get(voucher.prepared_by) ?? "—";
  const approvedByName = voucher.approved_by
    ? (names.get(voucher.approved_by) ?? "—")
    : null;
  const categoryById = new Map(
    categoryResult.data.map((category) => [category.id, category.name]),
  );
  const lines = itemsResult.data.map((item) => ({
    particulars: item.particulars,
    amount: String(item.amount),
    category_name: categoryById.get(item.category_id) ?? "—",
  }));
  const distinctCategories = new Set(lines.map((line) => line.category_name));
  const budgetVoucher = (voucher as typeof voucher & {flow_version?:number}).flow_version === 2;
  const categoryName =
    distinctCategories.size > 1
      ? "Multiple categories"
      : (categoryById.get(voucher.category_id) ?? "—");
  const fundName = fundResult.data?.name ?? "—";
  // phase 71: an approver comes before the cash only above the per-transaction limit
  const approvalThreshold = fundResult.data?.per_txn_limit ?? fundResult.data?.approval_threshold ?? 3000;
  const status: VoucherStatus = isVoucherStatus(voucher.status)
    ? voucher.status
    : "draft";

  const [advanceResult, needsApprovalResult, receiptUrl, paperUrl, history, filing] = await Promise.all([advanceAsked, needsApprovalAsked, receiptAsked, paperAsked, historyAsked, filingAsked]);
  const advance = advanceResult?.error ? null : (advanceResult?.data?.[0] ?? null);
  // Only ever link to Google's own domains, whatever is stored.
  const driveLink = (url: string | null) =>
    url && /^https:\/\/(drive|docs)\.google\.com\//.test(url) ? url : null;
  const receiptDriveUrl = driveLink(voucher.receipt_drive_url);
  const paperDriveUrl = driveLink(voucher.paper_drive_url);

  const auditRows = history?.rows ?? [];
  const auditNames = history?.names ?? null;

  const [msgs, story, holders] = await Promise.all([getMessages(), storyAsked, holdersAsked]);
  const w = msgs.advances;
  const row = story?.advance;
  // a flag or a void says why; a cancelled advance has its own card below
  const now: Now | null =
    status === "rejected" ? { title: w.now.flaggedTitle, body: <>{voucher.reject_reason ? <>“{voucher.reject_reason}” </> : null}{w.now.flaggedBody}</>, bad: true }
    : status === "void" && !advance?.cancelled ? { title: w.now.void, body: voucher.void_reason, bad: true }
    : null;
  return (
    <>
      <AdvanceFrame
        story={story}
        holders={holders}
        isRequester={user.role === "requester"}
        w={w}
        here={{ paper: "voucher", title: voucher.particulars, line: `${voucher.payee} · ${fundName} · ${voucher.pcv_number}` }}
        buttons={<PrintButton />}
        now={now}
        act={
          <>
            <VoucherActions
              voucher={{
                id: voucher.id,
                fund_id: voucher.fund_id,
                payee: voucher.payee,
                amount: String(voucher.amount),
                status,
                released_at: voucher.released_at,
                approval_threshold: String(approvalThreshold),
                needs_approval: needsApprovalResult.error ? Number(voucher.amount) > Number(approvalThreshold) : Boolean(needsApprovalResult.data),
                prepared_by: voucher.prepared_by,
                receipt_path: voucher.receipt_path,
                no_receipt_reason: voucher.no_receipt_reason,
                flow_version: (voucher as typeof voucher & {flow_version?:number}).flow_version,
                replenishment_id: voucher.replenishment_id,
              }}
              viewer={{ id: user.id, role: user.role, approvesFunds: user.approvesFunds }}
              solid={Boolean(row?.mine)}
            />
            {story ? <NextAct story={story} here="voucher" lastMode={user.liquidationMode ?? null} w={w} keepGoing={msgs.home.keepGoing} /> : null}
          </>
        }
        top={advance?.cancelled ? null : <FileForPanel voucherId={voucher.id} filing={filing} />}
        history={
          auditNames ? (
            <details className="group border-t pt-3">
              <summary className="cursor-pointer text-sm font-semibold text-brand-text">Full audit history ({auditRows.length})</summary>
              <div className="space-y-4 pt-3">
                {auditRows.length === 0 ? <p className="text-sm text-muted-foreground">No audit entries yet.</p> : null}
                {auditRows.map((entry) => (
                  <div key={entry.id} className="space-y-2">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                      <span className="font-semibold [overflow-wrap:anywhere]">{entry.actor_id ? (auditNames.people.get(entry.actor_id) ?? msgs.audit.formerUser) : msgs.audit.app} {auditDid(entry, msgs.audit)}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(entry.created_at)}</span>
                    </p>
                    <AuditChanges row={entry} names={auditNames} w={msgs.audit} />
                  </div>
                ))}
              </div>
            </details>
          ) : null
        }
        below={
          <>
            {advance && voucher.released_at && (advance.cancelled || advance.can_cancel) ? (
              <CancelAdvancePanel
                voucherId={voucher.id}
                amount={Number(voucher.amount)}
                state={advance}
                today={manilaDay(new Date())}
                releasedOn={manilaDay(voucher.released_at)}
              />
            ) : null}
            {!budgetVoucher && (receiptUrl || voucher.no_receipt_reason) ? <Card>
              <CardHeader>
                <CardTitle>Receipt</CardTitle>
                <CardDescription>
                  {voucher.receipt_path
                    ? "Signed link, valid for one hour."
                    : "No receipt photo on file."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ReceiptViewer
                  url={receiptUrl}
                  noReceiptReason={voucher.no_receipt_reason}
                />
                {receiptDriveUrl ? <DriveLink href={receiptDriveUrl} /> : null}
              </CardContent>
            </Card> : null}

            {paperUrl ? (
              <Card>
                <CardHeader>
                  <CardTitle>Paper voucher</CardTitle>
                  <CardDescription>
                    Photo of the signed paper copy. Signed link, valid for one hour.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ReceiptViewer url={paperUrl} noReceiptReason={null} />
                  {paperDriveUrl ? <DriveLink href={paperDriveUrl} /> : null}
                </CardContent>
              </Card>
            ) : null}
          </>
        }
      >
        <GlanceCard icon={ReceiptText} title={w.voucher} hint={`${voucher.pcv_number} · ${formatDate(voucher.voucher_date)}`} width={story?.items.length ? "all" : "main"} value={formatPHPBig(voucher.amount)}>
                <div><StatusBadge status={status} /></div>
                {/* only what is known: the frame already says what is still to come */}
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[15px]">
                  <Detail label="Payee" value={voucher.payee} />
                  <Detail label="Prepared by" value={preparedByName} />
                  {!budgetVoucher ? <Detail label="Category" value={categoryName} /> : voucher.paper_pcv_number ? <Detail label="Receipt / voucher number" value={voucher.paper_pcv_number} /> : null}
                  {voucher.released_at ? <Detail label="Cash released" value={formatDateTime(voucher.released_at)} /> : null}
                  {approvedByName ? <Detail label="Reviewed by" value={`${approvedByName}${voucher.approved_at ? ` · ${formatDateTime(voucher.approved_at)}` : ""}`} /> : null}
                  {voucher.replenishment_id ? <Detail label="Replenishment" value="Included in a replenishment" /> : null}
                </dl>

                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {lines.length > 1 ? `Particulars (${lines.length} lines)` : "Particulars"}
                  </p>
                  <ul className="divide-y divide-border rounded-md border border-border text-sm">
                    {lines.map((line, index) => (
                      <li
                        key={index}
                        className="flex items-start justify-between gap-4 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="whitespace-pre-wrap">{line.particulars}</p>
                          {!budgetVoucher && lines.length > 1 ? (
                            <p className="text-xs text-muted-foreground">
                              {line.category_name}
                            </p>
                          ) : null}
                        </div>
                        <MoneyText value={line.amount} />
                      </li>
                    ))}
                  </ul>
                </div>
        </GlanceCard>
      </AdvanceFrame>

      <div className="hidden print:block">
        <VoucherPrint
          budgetVoucher={budgetVoucher}
          documentNumber={voucher.paper_pcv_number}
          pcvNumber={voucher.pcv_number}
          fundName={fundName}
          voucherDate={voucher.voucher_date}
          payee={voucher.payee}
          lines={lines}
          amount={String(voucher.amount)}
          categoryName={categoryName}
          status={status}
          preparedByName={preparedByName}
          approvedByName={approvedByName}
          approvedAt={voucher.approved_at}
          releasedAt={voucher.released_at}
          noReceiptReason={voucher.no_receipt_reason}
          voidReason={voucher.void_reason}
        />
      </div>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="font-medium [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

function DriveLink({ href }: { href: string }) {
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      Also saved in{" "}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-foreground underline underline-offset-2"
      >
        Google Drive
      </a>
      .
    </p>
  );
}

async function loadHistory(supabase: Awaited<ReturnType<typeof createClient>>, voucherId: string) {
  const { data, error } = await supabase
    .from("audit_log")
    .select("id, entity_type, entity_id, action, actor_id, old_data, new_data, created_at")
    .eq("entity_type", "vouchers")
    .eq("entity_id", voucherId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(error.message);
  const rows: AuditRow[] = data;
  return { rows, names: await loadAuditNames(supabase as unknown as SupabaseClient<WorkflowDatabase>, rows) };
}
