import { isAuditDoing, isAuditGroup, type AuditDoing, type AuditGroup } from "@/lib/audit";

export type AuditFilters = { group: AuditGroup | ""; did: AuditDoing | ""; who: string; from: string; to: string; page: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const realDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** The filters in the address; anything that makes no sense is left out. */
export function readAuditFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  const one = (key: string) => { const value = params[key]; return (Array.isArray(value) ? value[0] : value) ?? ""; };
  const page = Number.parseInt(one("page"), 10);
  const group = one("group"), did = one("did");
  return {
    group: isAuditGroup(group) ? group : "",
    did: isAuditDoing(did) ? did : "",
    who: UUID.test(one("who")) ? one("who") : "",
    from: realDay(one("from")) ? one("from") : "",
    to: realDay(one("to")) ? one("to") : "",
    page: page > 0 && page < 100000 ? page : 1,
  };
}

export function auditUrl(filters: AuditFilters, change: Partial<AuditFilters> = {}): string {
  const next = { ...filters, ...change };
  const query = new URLSearchParams();
  for (const key of ["group", "did", "who", "from", "to"] as const) if (next[key]) query.set(key, next[key]);
  if (next.page > 1) query.set("page", String(next.page));
  const text = query.toString();
  return text ? `/audit?${text}` : "/audit";
}
