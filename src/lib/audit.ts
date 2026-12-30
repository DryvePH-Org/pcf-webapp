import type { Messages } from "@/i18n";
import type { Json } from "@/lib/database.types";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatPHP } from "@/lib/money";

// The audit log keeps one row for every database row that changed. This file turns them into what a person did.

export type AuditRow = {
  id: number;
  entity_type: string;
  entity_id: string;
  action: string;
  actor_id: string | null;
  old_data: Json | null;
  new_data: Json | null;
  created_at: string;
};
export type AuditWords = Messages["audit"];

export const AUDIT_GROUPS = {
  advances: ["budget_requests", "vouchers", "advance_cancellations", "overdraw_approvals"],
  liquidations: ["liquidations", "liquidation_items", "liquidation_revisions", "liquidation_receipt_lines", "cash_settlements"],
  replenishments: ["replenishments", "replenishment_items"],
  funds: ["funds", "cash_counts"],
  people: ["profiles"],
  sheets: ["sheet_workbooks"],
} as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export const isAuditGroup = (value: string | undefined): value is AuditGroup => value !== undefined && Object.hasOwn(AUDIT_GROUPS, value);

export const AUDIT_DOINGS = ["created", "changed", "status", "self", "void", "removed"] as const;
export type AuditDoing = (typeof AUDIT_DOINGS)[number];
export const isAuditDoing = (value: string | undefined): value is AuditDoing => (AUDIT_DOINGS as readonly (string | undefined)[]).includes(value);

type Fields = Record<string, unknown>;
const toRecord = (value: Json | null): Fields => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

// Bookkeeping columns the trigger always touches; not useful in a list of changes.
const NOISY_FIELDS = new Set(["created_at", "updated_at"]);
const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export type AuditDiffRow = { field: string; before: unknown; after: unknown };
/** The fields that are not the same before and after, as they are stored. */
export function buildAuditDiff(oldData: Json | null, newData: Json | null): AuditDiffRow[] {
  const old = toRecord(oldData);
  const next = toRecord(newData);
  return [...new Set([...Object.keys(old), ...Object.keys(next)])]
    .filter((field) => !NOISY_FIELDS.has(field) && !same(old[field], next[field]))
    .sort()
    .map((field) => ({ field, before: old[field] ?? null, after: next[field] ?? null }));
}

/** The key of what was done in the "did" words. */
export function auditDoing(row: AuditRow): string {
  const action = row.action.toLowerCase();
  const type = row.entity_type;
  const old = toRecord(row.old_data);
  const next = toRecord(row.new_data);
  if (action === "self_approval") {
    if (next.step === "voucher_approved") return "vouchers.self_approved";
    if (next.step === "approver_step") return "budget_requests.self_step";
    if (next.step === "reimbursement_approved") return "liquidations.self_extra";
    return `${type}.self`;
  }
  if (action === "user_removed") return "profiles.delete";
  if (type === "funds" && action === "update") {
    // a custodian or an approver was added (only "after") or taken away (only "before")
    for (const person of ["custodian", "approver"]) {
      if (`${person}_id` in next && !row.old_data) return `funds.${person}_added`;
      if (`${person}_id` in old && !row.new_data) return `funds.${person}_removed`;
    }
    if ("custodian_approver" in next) return next.custodian_approver ? "funds.both_on" : "funds.both_off";
    if (!same(old.custodian_self_approval, next.custodian_self_approval)) return next.custodian_self_approval ? "funds.self_on" : "funds.self_off";
  }
  if (type === "profiles" && action === "update") {
    if ("password" in next) return "profiles.password";
    if (!same(old.is_active, next.is_active)) return next.is_active ? "profiles.on" : "profiles.off";
    if (!same(old.role, next.role) || !same(old.also_custodian, next.also_custodian)) return "profiles.role";
    if (row.actor_id === row.entity_id) return "profiles.own";
  }
  if (type === "cash_settlements" && action === "insert") return `cash_settlements.${text(next.kind) ?? "return"}`;
  if (type === "sheet_workbooks" && action === "update" && !row.actor_id) return "sheet_workbooks.read";
  // the lines of a form are taken out and written again by the person who saves it; with nobody there, they were removed
  if (action === "delete" && !row.actor_id) return `${type}.delete`;
  if (["liquidation_items", "liquidation_revisions", "liquidation_receipt_lines", "replenishment_items"].includes(type)) return `${type}.any`;
  if (action === "status_change") return `${type}.${text(next.status) ?? "update"}`;
  return `${type}.${action}`;
}

export function auditDid(row: AuditRow, w: AuditWords): string {
  const removed = ["delete", "user_removed"].includes(row.action.toLowerCase());
  return w.did[auditDoing(row)] ?? (removed ? w.did.removed : (w.did[`${row.entity_type}.update`] ?? w.did.changed));
}

// Which of the rows saved by one press says best what was done: the first in this list.
const MAIN = [
  "data_deletion", "advance_cancellations", "cash_settlements", "vouchers.void", "vouchers.released", "replenishments", "liquidations.approved", "liquidations.flagged", "liquidations.submitted", "liquidations.draft",
  "overdraw_approvals", "budget_requests", "vouchers", "liquidation_receipt_lines", "liquidations", "liquidation_revisions", "cash_counts", "funds", "profiles",
];
function weight(row: AuditRow): number {
  const doing = auditDoing(row);
  const place = MAIN.findIndex((key) => doing === key || (!key.includes(".") && row.entity_type === key));
  return place < 0 ? MAIN.length : place;
}

export type AuditEvent = { key: string; at: string; actor: string | null; main: AuditRow; rows: AuditRow[] };
/** Everything one press of a button saved carries the same moment and the same person, so it is one line. */
export function auditEvents(rows: AuditRow[]): AuditEvent[] {
  const events = new Map<string, AuditRow[]>();
  for (const row of rows) {
    const key = `${row.created_at}|${row.actor_id ?? ""}`;
    events.set(key, [...(events.get(key) ?? []), row]);
  }
  return [...events].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => weight(a) - weight(b) || a.id - b.id);
    return { key, at: sorted[0].created_at, actor: sorted[0].actor_id, main: sorted[0], rows: sorted };
  });
}

export type AuditNames = { people: Map<string, string>; funds: Map<string, string>; records: Map<string, string> };
const PERSON_FIELDS = new Set(["custodian_id", "approver_id", "prepared_by", "approved_by", "reviewed_by", "requested_by", "paid_by", "decided_by", "counted_by"]);
const MONEY_FIELDS = new Set(["amount", "total", "total_spent", "amount_received", "counted_cash", "expected_cash", "variance", "cash_on_hand", "per_txn_limit", "approval_threshold", "handed_over_amount"]);
const WORD_FIELDS = new Set(["status", "role", "kind", "reason_code", "language"]);
/** a name that says the same as an id beside it */
const TWICE: Record<string, string> = { fund_name: "fund_id", reviewer_name: "reviewed_by", approver_name: "approver_id" };

export function auditValue(field: string, value: unknown, names: AuditNames, w: AuditWords, type = ""): string {
  if (value === null || value === undefined || value === "") return w.empty;
  if (typeof value === "boolean") return value ? w.yes : w.no;
  if (field === "receipt_path") return w.attached;
  if (field === "fund_id") return names.funds.get(String(value)) ?? String(value);
  if (PERSON_FIELDS.has(field)) return names.people.get(String(value)) ?? w.formerUser;
  if (MONEY_FIELDS.has(field) && Number.isFinite(Number(value))) return formatPHP(Number(value));
  if (WORD_FIELDS.has(field)) return w.values[`${type}.${String(value)}`] ?? w.values[String(value)] ?? String(value);
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDateTime(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export type AuditChange = { label: string; before: string | null; after: string };
/** The changes with a name people know. A new or removed record shows what it holds, a changed one before and after. */
export function auditChanges(row: AuditRow, names: AuditNames, w: AuditWords): AuditChange[] {
  const both = Boolean(row.old_data && row.new_data);
  const diff = buildAuditDiff(row.old_data, row.new_data);
  const shown = new Set(diff.map((change) => change.field));
  return diff
    .filter((change) => w.fields[change.field] && !(TWICE[change.field] && shown.has(TWICE[change.field])))
    .filter((change) => both || !["", false].includes((change.after ?? change.before) as string | boolean))
    .map((change) => ({
      label: w.fields[change.field],
      before: both ? auditValue(change.field, change.before, names, w, row.entity_type) : null,
      after: auditValue(change.field, both ? change.after : (change.after ?? change.before), names, w, row.entity_type),
    }));
}

/** The record that owns this one: a receipt line belongs to its liquidation. */
export function auditOwner(row: AuditRow): { type: string; id: string } {
  const data = { ...toRecord(row.old_data), ...toRecord(row.new_data) };
  const owner = (type: string, field: string) => (text(data[field]) ? { type, id: String(data[field]) } : null);
  const found =
    ["liquidation_items", "liquidation_revisions", "liquidation_receipt_lines", "cash_settlements"].includes(row.entity_type) ? owner("liquidations", "liquidation_id")
    : row.entity_type === "replenishment_items" ? owner("replenishments", "replenishment_id")
    : row.entity_type === "advance_cancellations" ? (owner("vouchers", "voucher_id") ?? owner("budget_requests", "request_id"))
    : row.entity_type === "overdraw_approvals" ? (owner("liquidations", "liquidation_id") ?? owner("vouchers", "voucher_id"))
    : null;
  return found ?? { type: row.entity_type, id: row.entity_id };
}

const short = (value: string | null | undefined) => (value && value.length > 70 ? `${value.slice(0, 69).trimEnd()}…` : value);
/** What it was done to, such as "Voucher P-101 · Office", and its amount. */
export function auditSubject(row: AuditRow, names: AuditNames, w: AuditWords): { what: string; amount: string | null } {
  const data = { ...toRecord(row.old_data), ...toRecord(row.new_data) };
  const owner = auditOwner(row);
  const known = names.records.get(owner.id);
  const fund = owner.type === "funds" ? null : (names.funds.get(String(data.fund_id ?? "")) ?? text(data.fund_name));
  const person = row.entity_type === "funds" ? names.people.get(String(data.custodian_id ?? data.approver_id ?? "")) : null;
  const name =
    owner.type === "funds" ? (names.funds.get(owner.id) ?? text(data.name))
    : owner.type === "profiles" ? (names.people.get(owner.id) ?? text(data.full_name))
    // a request's own number is a long code: what it is for says more
    : owner.type === "budget_requests" ? short(text(data.purpose) ?? known)
    : owner.type === row.entity_type ? (text(data.pcv_number) ?? text(data.request_no) ?? text(data.name) ?? known)
    : known;
  const amount = ["amount", "total", "total_spent", "amount_received", "counted_cash"].map((field) => data[field]).find((value) => value !== null && value !== undefined && Number(value) > 0);
  return {
    what: [[w.records[owner.type] ?? owner.type.replaceAll("_", " "), name].filter(Boolean).join(owner.type === "budget_requests" ? ": " : " "), person, fund].filter(Boolean).join(" · "),
    amount: amount === undefined ? null : formatPHP(Number(amount)),
  };
}

const PAGES: Record<string, string> = { vouchers: "/vouchers", replenishments: "/replenishments", liquidations: "/liquidations", budget_requests: "/requests" };
/** Where the record is, or nothing when it has no page or is gone. */
export function auditHref(row: AuditRow): string | null {
  const owner = auditOwner(row);
  if (owner.type === row.entity_type && ["delete", "user_removed"].includes(row.action.toLowerCase())) return null;
  return PAGES[owner.type] ? `${PAGES[owner.type]}/${owner.id}` : null;
}
