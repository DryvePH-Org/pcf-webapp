import { formatPHP } from "@/lib/money";
import { shortRef } from "@/lib/refs";
import { createAdminClient } from "@/lib/supabase/admin";

import { notify, recipientById, recipientsByRole } from "./deliver";

// A payment that takes a fund below zero: what it is, and where it lives in the app.
async function loadOverdraw(id: string) {
  const admin = createAdminClient();
  const { data: ask, error } = await admin
    .from("overdraw_approvals")
    .select("id, kind, fund_id, voucher_id, liquidation_id, amount, cash_on_hand, status, requested_by, decided_by, decision_note")
    .eq("id", id)
    .single();
  if (error) throw error;

  const [{ data: fund }, { data: voucher }, { data: people }] = await Promise.all([
    admin.from("funds").select("name").eq("id", ask.fund_id).maybeSingle(),
    ask.voucher_id
      ? admin.from("vouchers").select("pcv_number, payee").eq("id", ask.voucher_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("profiles").select("id, full_name").in("id", [ask.requested_by, ask.decided_by].filter((v): v is string => Boolean(v))),
  ]);
  const name = (userId: string | null) => people?.find((p) => p.id === userId)?.full_name ?? "Someone";
  const what = ask.kind === "release"
    ? `the release of voucher ${voucher?.pcv_number ?? ""}`.trim()
    : `a reimbursement on liquidation ${shortRef(ask.liquidation_id ?? "")}`;
  const path = ask.kind === "release" ? `/vouchers/${ask.voucher_id}` : `/liquidations/${ask.liquidation_id}`;
  const after = ask.cash_on_hand - ask.amount;
  const rows = [
    { label: "Fund", value: fund?.name ?? "—" },
    { label: ask.kind === "release" ? "Voucher" : "Reimbursement", value: ask.kind === "release" ? `${voucher?.pcv_number ?? "—"} · ${voucher?.payee ?? ""}` : formatPHP(ask.amount) },
    { label: "Amount", value: formatPHP(ask.amount) },
    { label: "Cash on hand now", value: formatPHP(ask.cash_on_hand) },
    { label: "Cash on hand after", value: formatPHP(after) },
  ];
  return { ask, fundName: fund?.name ?? "the fund", what, path, rows, name };
}

export async function notifyOverdrawRequested(id: string) {
  const { ask, fundName, what, rows, name } = await loadOverdraw(id);
  await notify({
    event: "fund.overdraw_requested",
    entityType: "overdraw_approvals",
    entityId: id,
    recipients: await recipientsByRole(["admin"], { exclude: [ask.requested_by] }),
    subject: `Approve going below zero: ${fundName} needs ${formatPHP(ask.amount - ask.cash_on_hand)} more`,
    content: () => ({
      tone: "action",
      heading: `${fundName} does not have enough cash`,
      paragraphs: [
        `${name(ask.requested_by)} asks to go ahead with ${what}. The fund has ${formatPHP(ask.cash_on_hand)} and this needs ${formatPHP(ask.amount)}, so the fund would go below zero. Nothing is paid until you approve.`,
      ],
      rows,
      cta: { label: "Approve or decline", path: "/approvals" },
    }),
  });
}

export async function notifyOverdrawDecided(id: string) {
  const { ask, fundName, what, path, rows, name } = await loadOverdraw(id);
  const recipient = await recipientById(ask.requested_by);
  if (!recipient || ask.decided_by === ask.requested_by) return;
  const approved = ask.status === "approved";
  await notify({
    event: "fund.overdraw_decided",
    entityType: "overdraw_approvals",
    entityId: id,
    recipients: [recipient],
    subject: approved
      ? `Approved: ${fundName} may go below zero for ${formatPHP(ask.amount)}`
      : `Declined: ${fundName} stays above zero`,
    content: () => ({
      tone: approved ? "action" : "alert",
      heading: approved ? "You can go ahead now" : "Not approved",
      paragraphs: [
        approved
          ? `${name(ask.decided_by)} approved ${what} even though the fund is short. Open it and release the cash; the fund's balance will go below zero.`
          : `${name(ask.decided_by)} declined ${what}.${ask.decision_note ? ` Reason: ${ask.decision_note}` : ""} Wait for a replenishment, or ask again later.`,
      ],
      rows,
      cta: { label: "Open it", path },
    }),
  });
}
