// The approver's monitor: every open cash advance, where it is, who has it and for how long. Nothing here stops
// anyone; it only shows what is moving and what needs a look.

export type MonitorStage =
  | "requested"
  | "waiting_approver"
  | "approved"
  | "cash_out"
  | "receipts_in"
  | "sent_back"
  | "to_review"
  | "flagged";

export const STAGE_LABEL: Record<MonitorStage, { label: string; who: string }> = {
  requested: { label: "Requested", who: "Custodian" },
  waiting_approver: { label: "Large: waiting for approver", who: "Approver" },
  approved: { label: "Approved, cash not out yet", who: "Custodian" },
  cash_out: { label: "Cash out", who: "Requester" },
  receipts_in: { label: "Receipts in", who: "Custodian" },
  sent_back: { label: "Sent back for fixing", who: "Requester" },
  to_review: { label: "Finished: to review", who: "Approver" },
  flagged: { label: "Flagged", who: "Custodian" },
};

export type MonitorFlag = "large" | "late" | "flagged" | "edited" | "low_cash";
export const FLAG_LABEL: Record<MonitorFlag, string> = {
  large: "Large",
  late: "Receipts late",
  flagged: "Flagged",
  edited: "Changed by custodian",
  low_cash: "Fund cash low",
};

export type MonitorRequest = {
  id: string;
  request_no: string;
  requester_name: string;
  purpose: string;
  amount: number;
  status: string;
  fund_id: string;
  created_at: string;
  reviewed_at: string | null;
  approver_at: string | null;
  edited_at: string | null;
};
export type MonitorVoucher = {
  id: string;
  pcv_number: string;
  payee: string;
  particulars: string;
  amount: number;
  status: string;
  fund_id: string;
  released_at: string | null;
  updated_at: string;
  budget_request_id: string | null;
};
export type MonitorLiquidation = { voucher_id: string; status: string; updated_at: string };

export type MonitorRow = {
  key: string;
  href: string;
  ref: string;
  person: string;
  what: string;
  amount: number;
  fundId: string;
  stage: MonitorStage;
  since: string;
  flags: MonitorFlag[];
};

// Receipts are due 48 hours after the cash goes out.
const LIQUIDATION_HOURS = 48;

export function buildMonitor(
  input: {
    requests: MonitorRequest[];
    vouchers: MonitorVoucher[];
    liquidations: MonitorLiquidation[];
    limits: Map<string, number>;
    lowCash: Set<string>;
  },
  now: Date,
): MonitorRow[] {
  const rows: MonitorRow[] = [];
  const editedRequests = new Set(input.requests.filter((r) => r.edited_at).map((r) => r.id));
  const lowFlag = (fundId: string): MonitorFlag[] => (input.lowCash.has(fundId) ? ["low_cash"] : []);
  const large = (fundId: string, amount: number): MonitorFlag[] => (amount > (input.limits.get(fundId) ?? Infinity) ? ["large"] : []);

  for (const r of input.requests) {
    const stage: MonitorStage | null =
      r.status === "submitted" ? "requested" : r.status === "awaiting_approver" ? "waiting_approver" : r.status === "approved" ? "approved" : null;
    if (!stage) continue;
    rows.push({
      key: `r:${r.id}`,
      href: `/requests/${r.id}`,
      ref: r.request_no,
      person: r.requester_name,
      what: r.purpose,
      amount: r.amount,
      fundId: r.fund_id,
      stage,
      since: stage === "requested" ? r.created_at : stage === "approved" ? (r.approver_at ?? r.reviewed_at ?? r.created_at) : (r.reviewed_at ?? r.created_at),
      flags: [...large(r.fund_id, r.amount), ...(r.edited_at ? (["edited"] as MonitorFlag[]) : []), ...lowFlag(r.fund_id)],
    });
  }

  const liquidationOf = new Map(input.liquidations.map((l) => [l.voucher_id, l]));
  for (const v of input.vouchers) {
    if (!v.released_at && v.status !== "rejected") continue;
    const liquidation = liquidationOf.get(v.id);
    let stage: MonitorStage;
    let since = v.released_at ?? v.updated_at;
    if (v.status === "rejected") {
      stage = "flagged";
      since = v.updated_at;
    } else if (v.status !== "released") continue;
    else if (!liquidation || liquidation.status === "draft") stage = "cash_out";
    else if (liquidation.status === "submitted") {
      stage = "receipts_in";
      since = liquidation.updated_at;
    } else if (liquidation.status === "flagged") {
      stage = "sent_back";
      since = liquidation.updated_at;
    } else {
      stage = "to_review";
      since = liquidation.updated_at;
    }
    const late = stage === "cash_out" && v.released_at !== null && now.getTime() - new Date(v.released_at).getTime() > LIQUIDATION_HOURS * 3600_000;
    rows.push({
      key: `v:${v.id}`,
      href: `/vouchers/${v.id}`,
      ref: v.pcv_number,
      person: v.payee,
      what: v.particulars,
      amount: v.amount,
      fundId: v.fund_id,
      stage,
      since,
      flags: [
        ...large(v.fund_id, v.amount),
        ...(late ? (["late"] as MonitorFlag[]) : []),
        ...(stage === "flagged" ? (["flagged"] as MonitorFlag[]) : []),
        ...(v.budget_request_id && editedRequests.has(v.budget_request_id) ? (["edited"] as MonitorFlag[]) : []),
        ...lowFlag(v.fund_id),
      ],
    });
  }
  // the longest-waiting first
  return rows.sort((a, b) => a.since.localeCompare(b.since));
}

// "3 h", "2 d": how long it has been where it is.
export function ageLabel(since: string, now: Date): string {
  const hours = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 3600_000));
  if (hours < 1) return "just now";
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}
