import { shortRef } from "@/lib/refs";
import { formatPHP } from "@/lib/money";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";

import { audienceFor, fundPeople, notAsked, type AudienceKind } from "./routing";
import {
  notify,
  recipientById,
  recipientsByRole,
  type Recipient,
} from "./deliver";

type Row = { label: string; value: string };

// The people involved with this fund for this kind of notification (see audienceFor).
export async function recipientsFor(kind: AudienceKind, fundId: string, involved: (string | null | undefined)[], skip: string[]) {
  const audience = audienceFor(kind, await fundPeople(fundId), involved);
  return recipientsByRole(audience.roles, { include: audience.include, exclude: skip });
}

// Everyone who can take the approver's step now, for a request or replenishment these people asked for or reviewed.
export async function approversToAsk(fundId: string, involved: (string | null | undefined)[]) {
  const people = await fundPeople(fundId);
  const audience = audienceFor("needs_approval", people);
  return recipientsByRole(audience.roles, { include: audience.include, exclude: notAsked(people, involved) });
}

async function nameOf(userId: string | null | undefined) {
  if (!userId) return "Someone";
  const { data } = await createAdminClient()
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  return data?.full_name ?? "Someone";
}

async function loadVoucher(id: string) {
  const admin = createAdminClient();
  const { data: voucher, error } = await admin
    .from("vouchers")
    .select(
      "id, pcv_number, payee, particulars, amount, receipt_path, no_receipt_reason, reject_reason, void_reason, prepared_by, fund_id, category_id, budget_request_id",
    )
    .eq("id", id)
    .single();
  if (error) throw error;

  const [{ data: fund }, { data: items }] = await Promise.all([
    admin.from("funds").select("name").eq("id", voucher.fund_id).maybeSingle(),
    admin
      .from("voucher_items")
      .select("particulars, amount, category_id")
      .eq("voucher_id", id)
      .order("position", { ascending: true }),
  ]);
  const lines = items ?? [];
  const multiple = lines.length > 1;

  const rows: Row[] = [
    { label: "Voucher", value: voucher.pcv_number },
    { label: "Payee", value: voucher.payee },
    { label: "Amount", value: formatPHP(voucher.amount) },
    { label: "Fund", value: fund?.name ?? "—" },
    ...(multiple
      ? lines.map((line, index) => ({
          label: `Line ${index + 1}`,
          value: `${line.particulars} — ${formatPHP(line.amount)}`,
        }))
      : [{ label: "Particulars", value: voucher.particulars }]),
    // Vouchers do not need a receipt (it belongs to the liquidation), so this shows only when there is one.
    ...(voucher.receipt_path ? [{ label: "Receipt", value: "Attached" }] : []),
  ];

  return { voucher, rows };
}

async function loadReplenishment(id: string) {
  const admin = createAdminClient();
  const { data: request, error } = await admin
    .from("replenishments")
    .select("id, request_no, total, requested_by, review_note, fund_id, status")
    .eq("id", id)
    .single();
  if (error) throw error;

  const [{ data: fund }, { count }] = await Promise.all([
    admin.from("funds").select("name").eq("id", request.fund_id).maybeSingle(),
    admin
      .from("vouchers")
      .select("id", { count: "exact", head: true })
      .eq("replenishment_id", id),
  ]);

  const rows: Row[] = [
    { label: "Request", value: request.request_no },
    { label: "Fund", value: fund?.name ?? "—" },
    { label: "Vouchers", value: String(count ?? 0) },
    { label: "Total", value: formatPHP(request.total) },
  ];

  return { request, rows };
}

const exclude = (...ids: (string | null | undefined)[]) =>
  ids.filter((id): id is string => Boolean(id));

// ----------------------------------------------------------------- vouchers

export async function notifyVoucherSubmitted(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.submitted",
    entityType: "vouchers",
    entityId: voucherId,
    // The fund's approvers; an administrator only when the fund has none.
    recipients: await recipientsFor("needs_approval", voucher.fund_id, [], exclude(actorId, voucher.prepared_by)),
    subject: `Approval needed before release: ${voucher.pcv_number} · ${formatPHP(voucher.amount)} to ${voucher.payee}`,
    content: () => ({
      tone: "action",
      heading: `${voucher.pcv_number} needs your approval before cash is released`,
      paragraphs: [
        `${actor} submitted a ${formatPHP(voucher.amount)} voucher. It is at or above the fund's approval amount, so no cash goes out until you approve it. You can also return it with a reason.`,
      ],
      rows,
      cta: { label: "Review vouchers", path: "/approvals" },
    }),
  });
}

export async function notifyVoucherPreApproved(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.pre_approved",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsByRole([], {
      include: [voucher.prepared_by],
      exclude: exclude(actorId),
    }),
    subject: `Approved — release the cash: ${voucher.pcv_number}`,
    content: () => ({
      tone: "action",
      heading: `${voucher.pcv_number} is approved`,
      paragraphs: [
        `${actor} approved this voucher. You can now release ${formatPHP(voucher.amount)} to ${voucher.payee}.`,
      ],
      rows,
      cta: { label: "Release the cash", path: `/vouchers/${voucherId}` },
    }),
  });
}

export async function notifyVoucherReturned(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.returned",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsByRole([], {
      include: [voucher.prepared_by],
      exclude: exclude(actorId),
    }),
    subject: `Returned: ${voucher.pcv_number} needs changes`,
    content: () => ({
      tone: "alert",
      heading: `${voucher.pcv_number} was returned`,
      paragraphs: [
        `${actor} returned this voucher before any cash was released. It is back in your drafts; fix it and submit it again, or void it.`,
      ],
      rows: [{ label: "Reason", value: voucher.reject_reason ?? "—" }, ...rows],
      cta: { label: "Open voucher", path: `/vouchers/${voucherId}` },
    }),
  });
}

export async function notifyVoucherReleased(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);

  // The person who asked for the budget needs to know the cash is ready and that
  // their liquidation clock has started.
  if (voucher.budget_request_id) {
    const admin = createAdminClient();
    const { data: request } = await admin
      .from("budget_requests")
      .select("id, request_no, requester_id")
      .eq("id", voucher.budget_request_id)
      .maybeSingle();
    if (request) {
      await notify({
        event: "voucher.released_to_requester",
        entityType: "vouchers",
        entityId: voucherId,
        recipients: await recipientsByRole([], { include: [request.requester_id], exclude: exclude(actorId) }),
        subject: `${voucher.pcv_number}: your cash is ready`,
        content: () => ({
          tone: "action",
          heading: "Your cash is ready",
          paragraphs: [
            `${actor} released ${formatPHP(voucher.amount)} for your budget request ${shortRef(request.request_no)}. Please file your liquidation within 48 hours.`,
          ],
          rows,
          cta: { label: "File your liquidation", path: `/requests/${request.id}` },
        }),
      });
    }
  }
  await notify({
    event: "voucher.released",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsFor("voucher_released", voucher.fund_id, [], exclude(actorId, voucher.prepared_by)),
    subject: `Review needed: ${voucher.pcv_number} · ${formatPHP(voucher.amount)} to ${voucher.payee}`,
    content: () => ({
      tone: "action",
      heading: `${voucher.pcv_number} is waiting for review`,
      paragraphs: [
        `${actor} released ${formatPHP(voucher.amount)} in cash for this voucher. The cash is already out of the fund, so please check the details, then approve it or flag a problem.`,
      ],
      rows,
      cta: { label: "Review vouchers", path: "/approvals" },
    }),
  });
}

export async function notifyVoucherApproved(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.approved",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsByRole([], {
      include: [voucher.prepared_by],
      exclude: exclude(actorId),
    }),
    subject: `Approved: ${voucher.pcv_number}`,
    content: () => ({
      tone: "info",
      heading: `${voucher.pcv_number} was approved`,
      paragraphs: [`${actor} reviewed and approved this voucher. No action is needed.`],
      rows,
      cta: { label: "Open voucher", path: `/vouchers/${voucherId}` },
    }),
  });
}

export async function notifyVoucherFlagged(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.flagged",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsFor("stopped", voucher.fund_id, [voucher.prepared_by], exclude(actorId)),
    subject: `Flagged: ${voucher.pcv_number} needs attention`,
    content: () => ({
      tone: "alert",
      heading: `${voucher.pcv_number} was flagged`,
      paragraphs: [
        `${actor} flagged this voucher. Cash stays counted against the fund. Resolve the flag with the approver; actual returns and payments are recorded through liquidation settlement.`,
      ],
      rows: [{ label: "Reason", value: voucher.reject_reason ?? "—" }, ...rows],
      cta: { label: "Open voucher", path: `/vouchers/${voucherId}` },
    }),
  });
}

export async function notifyVoucherVoided(voucherId: string, actorId: string) {
  const { voucher, rows } = await loadVoucher(voucherId);
  const actor = await nameOf(actorId);
  await notify({
    event: "voucher.voided",
    entityType: "vouchers",
    entityId: voucherId,
    recipients: await recipientsFor("stopped", voucher.fund_id, [voucher.prepared_by], exclude(actorId)),
    subject: `Voided: ${voucher.pcv_number}`,
    content: () => ({
      tone: "alert",
      heading: `${voucher.pcv_number} was voided`,
      paragraphs: [
        `${actor} voided this voucher. The record is kept for the audit trail.`,
      ],
      rows: [{ label: "Reason", value: voucher.void_reason ?? "—" }, ...rows],
      cta: { label: "Open voucher", path: `/vouchers/${voucherId}` },
    }),
  });
}

// ------------------------------------------------------------ replenishments

// added: the custodian put late vouchers into a request that was already waiting, so its total went up
export async function notifyReplenishmentSubmitted(id: string, actorId: string, { added = false } = {}) {
  const { request, rows } = await loadReplenishment(id);
  const actor = await nameOf(actorId);
  await notify({
    event: "replenishment.submitted",
    entityType: "replenishments",
    entityId: id,
    recipients: await recipientsByRole(["accounting"], { exclude: exclude(actorId) }),
    subject: added
      ? `More vouchers in ${request.request_no}, now ${formatPHP(request.total)}`
      : `Replenishment ${request.request_no} is waiting for review (${formatPHP(request.total)})`,
    content: () => ({
      tone: "action",
      heading: `${request.request_no} is waiting for your review`,
      paragraphs: [
        added
          ? `${actor} added late vouchers to this replenishment request. The total is now ${formatPHP(request.total)}. Please check the vouchers and totals, then approve or reject it.`
          : `${actor} submitted a replenishment request. Please check the vouchers and totals, then approve or reject it.`,
      ],
      rows,
      cta: { label: "Review request", path: `/replenishments/${id}` },
    }),
  });
}

export async function notifyReplenishmentApproved(id: string, actorId: string) {
  const { request, rows } = await loadReplenishment(id);
  const actor = await nameOf(actorId);
  const awaitingApprover = String(request.status) === "accounting_approved";
  await notify({
    event: "replenishment.approved",
    entityType: "replenishments",
    entityId: id,
    recipients: awaitingApprover
      ? await recipientsFor("replenishment_awaits_approver", request.fund_id, [request.requested_by], exclude(actorId))
      : await recipientsByRole(["accounting"], { include: [request.requested_by], exclude: exclude(actorId) }),
    subject: `${awaitingApprover ? "Awaiting approver" : "Approved for cash handover"}: ${request.request_no}`,
    content: () => ({
      tone: "info",
      heading: `${request.request_no} ${awaitingApprover ? "passed Accounting review" : "was approved"}`,
      paragraphs: [
        awaitingApprover ? `${actor} completed Accounting review. The fund's approver must approve the request before cash handover.` : `${actor} approved this replenishment. Accounting can now hand cash to the custodian and confirm the fund replenishment.`,
      ],
      rows,
      cta: { label: "Open request", path: `/replenishments/${id}` },
    }),
  });
  // A custodian who is also the approver of the fund approved what they prepared: always visible to the administrators.
  if (!awaitingApprover && actorId === request.requested_by) {
    await notify({
      event: "audit.self_approval", entityType: "replenishments", entityId: id, email: false,
      recipients: await recipientsByRole(["admin"], { exclude: [actorId] }),
      subject: `${request.request_no}: approved by ${actor}, who prepared it`,
      content: () => ({
        tone: "info", heading: `${actor} approved the replenishment they prepared`,
        paragraphs: [`${formatPHP(request.total)}, after Accounting's review. It is recorded in the audit log.`],
        rows, cta: { label: "Open request", path: `/replenishments/${id}` },
      }),
    });
  }
}

// The approver's 24 hours have passed (an hourly reminder), or 48 hours after Accounting (the administrators, once).
export async function notifyReplenishmentOverdue(id: string, who: "approver" | "admin", late: string) {
  const { request, rows } = await loadReplenishment(id);
  await notify({
    event: who === "approver" ? "replenishment.overdue" : "replenishment.overdue_admin",
    entityType: "replenishments",
    entityId: id,
    recipients:
      who === "approver"
        ? await approversToAsk(request.fund_id, [request.requested_by])
        : await recipientsByRole(["admin"]),
    subject: `${late}: ${request.request_no} is waiting for the approver`,
    content: () => ({
      tone: "alert",
      heading: `${request.request_no} is waiting for the approver (${late.toLowerCase()})`,
      paragraphs: [
        who === "approver"
          ? "The 24 hours to approve this replenishment have passed. Accounting cannot hand over the cash until it is approved or rejected."
          : "This replenishment has waited 48 hours since Accounting approved it, and the approver has not acted. Please follow up.",
      ],
      rows,
      cta: { label: "Open request", path: `/replenishments/${id}` },
    }),
  });
}

export async function notifyReplenishmentRejected(id: string, actorId: string) {
  const { request, rows } = await loadReplenishment(id);
  const actor = await nameOf(actorId);
  await notify({
    event: "replenishment.rejected",
    entityType: "replenishments",
    entityId: id,
    recipients: await recipientsFor("replenishment_stopped", request.fund_id, [request.requested_by], exclude(actorId)),
    subject: `Rejected: ${request.request_no} — vouchers returned`,
    content: () => ({
      tone: "alert",
      heading: `${request.request_no} was rejected`,
      paragraphs: [
        `${actor} rejected this request. Its vouchers are back in the pool, so they can be bundled into a new request once the issue is fixed.`,
      ],
      rows: [{ label: "Note", value: request.review_note ?? "—" }, ...rows],
      cta: { label: "Open request", path: `/replenishments/${id}` },
    }),
  });
}

export async function notifyReplenishmentClosed(id: string, actorId: string) {
  const { request, rows } = await loadReplenishment(id);
  const actor = await nameOf(actorId);
  await notify({
    event: "replenishment.closed",
    entityType: "replenishments",
    entityId: id,
    recipients: await recipientsFor("replenishment_stopped", request.fund_id, [request.requested_by], exclude(actorId)),
    subject: `Fund restored: ${request.request_no} is closed`,
    content: () => ({
      tone: "info",
      heading: `${request.request_no} is closed and the fund is restored`,
      paragraphs: [
        `${actor} closed this replenishment. Its vouchers are closed and the expected cash is back to the full fund amount.`,
      ],
      rows,
      cta: { label: "Open request", path: `/replenishments/${id}` },
    }),
  });
}

// ------------------------------------------------------------ fund and cash

export async function notifyLowBalance(fundId: string) {
  const admin = createAdminClient();
  const [{ data: fund }, { data: balance }] = await Promise.all([
    admin
      .from("funds")
      .select("name, amount, low_balance_pct")
      .eq("id", fundId)
      .single(),
    admin
      .from("fund_balance_v")
      .select("expected_cash, released_vouchers_total")
      .eq("fund_id", fundId)
      .single(),
  ]);
  if (!fund || !balance) return;

  const threshold = (fund.amount * fund.low_balance_pct) / 100;
  await notify({
    event: "fund.low_balance",
    entityType: "funds",
    entityId: fundId,
    recipients: await recipientsFor("low_balance", fundId, [], []),
    subject: `Low balance: ${fund.name} has ${formatPHP(balance.expected_cash ?? 0)} left`,
    content: () => ({
      tone: "alert",
      heading: `${fund.name} is running low`,
      paragraphs: [
        "Cash on hand has dropped below the warning level. Bundle the released vouchers into a replenishment request so the fund can be restored.",
      ],
      rows: [
        { label: "Cash on hand", value: formatPHP(balance.expected_cash ?? 0) },
        { label: "Unreplenished cash out", value: formatPHP(balance.released_vouchers_total ?? 0) },
        { label: "Fund amount", value: formatPHP(fund.amount) },
        {
          label: "Warning level",
          value: `${fund.low_balance_pct}% of the fund (${formatPHP(threshold)})`,
        },
      ],
      cta: { label: "Create a replenishment", path: "/replenishments" },
    }),
  });
}

export async function notifyFundAssignment(input: {
  userId: string;
  added: string[];
  removed: string[];
  actorId: string;
}) {
  if (input.added.length === 0 && input.removed.length === 0) return;
  const [recipient, actor] = await Promise.all([
    recipientById(input.userId),
    nameOf(input.actorId),
  ]);
  if (!recipient) return;

  const paragraphs: string[] = [];
  if (input.added.length > 0) {
    paragraphs.push(
      `${actor} made you the custodian of: ${input.added.join(", ")}. You can now record vouchers, count cash, and request replenishments for ${input.added.length === 1 ? "it" : "them"}.`,
    );
  }
  if (input.removed.length > 0) {
    paragraphs.push(
      `${actor} removed you as custodian of: ${input.removed.join(", ")}. You no longer see or work with ${input.removed.length === 1 ? "that fund" : "those funds"}.`,
    );
  }

  await notify({
    event: "fund.assignment_changed",
    entityType: "profiles",
    entityId: input.userId,
    recipients: [recipient],
    subject:
      input.added.length > 0
        ? `You're now the custodian of ${input.added.join(", ")}`
        : `You were removed as custodian of ${input.removed.join(", ")}`,
    content: () => ({
      tone: input.added.length > 0 ? "action" : "info",
      heading: "Your fund assignment changed",
      paragraphs,
      cta: { label: "Open the app", path: "/dashboard" },
    }),
  });
}

// -------------------------------------------------------------------- users

export async function notifyUserWelcome(userId: string, role: Role, actorId: string) {
  const [recipient, actor] = await Promise.all([recipientById(userId), nameOf(actorId)]);
  if (!recipient) return;
  await notify({
    event: "user.welcome",
    entityType: "profiles",
    entityId: userId,
    recipients: [recipient],
    subject: "You've been added to Petty Cash Fund",
    content: () => ({
      tone: "info",
      heading: "Your account is ready",
      paragraphs: [
        `${actor} added you to Petty Cash Fund as ${ROLE_LABELS[role]}.`,
        "Sign in with this email address and the password your administrator provides privately.",
      ],
      cta: { label: "Open the app", path: "/login" },
    }),
  });
}

export async function notifyUserRoleChanged(userId: string, role: Role, actorId: string) {
  const [recipient, actor] = await Promise.all([recipientById(userId), nameOf(actorId)]);
  if (!recipient) return;
  await notify({
    event: "user.role_changed",
    entityType: "profiles",
    entityId: userId,
    recipients: [recipient],
    subject: `Your Petty Cash role is now ${ROLE_LABELS[role]}`,
    content: () => ({
      tone: "info",
      heading: "Your role changed",
      paragraphs: [
        `${actor} changed your role to ${ROLE_LABELS[role]}. What you can see and do in the app has changed with it.`,
      ],
      cta: { label: "Open the app", path: "/dashboard" },
    }),
  });
}

export async function notifyUserAccessChanged(userId: string, active: boolean, actorId: string) {
  const [recipient, actor] = await Promise.all([recipientById(userId), nameOf(actorId)]);
  if (!recipient) return;
  await notify({
    event: "user.access_changed",
    entityType: "profiles",
    entityId: userId,
    recipients: [recipient],
    subject: active
      ? "Your Petty Cash access was restored"
      : "Your Petty Cash access was deactivated",
    content: () => ({
      tone: active ? "info" : "alert",
      heading: active ? "Your access was restored" : "Your access was deactivated",
      paragraphs: [
        active
          ? `${actor} restored your account. You can sign in again.`
          : `${actor} deactivated your account, so you can no longer sign in. Contact an administrator if you think this is a mistake.`,
      ],
      cta: active ? { label: "Open the app", path: "/login" } : undefined,
    }),
  });
}

export type { Recipient };
