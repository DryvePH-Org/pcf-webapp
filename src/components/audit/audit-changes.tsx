import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "@/components/shared/link";

import { auditChanges, auditDid, auditHref, auditSubject, buildAuditDiff, type AuditEvent, type AuditNames, type AuditRow, type AuditWords } from "@/lib/audit";

const raw = (value: unknown) => {
  if (value === null || value === undefined) return "—";
  const full = typeof value === "object" ? JSON.stringify(value) : String(value);
  return full.length > 300 ? `${full.slice(0, 300)}…` : full;
};

/** What changed in one record: each detail by its name, before and after. */
export function AuditChanges({ row, names, w }: { row: AuditRow; names: AuditNames; w: AuditWords }) {
  const changes = auditChanges(row, names, w);
  const all = buildAuditDiff(row.old_data, row.new_data);
  return (
    <div className="space-y-2.5">
      {changes.length ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {changes.map((change, index) => (
            <div key={`${change.label}-${index}`} className="min-w-0">
              <dt className="text-[13px] leading-snug text-muted-foreground">{change.label}</dt>
              <dd className="flex flex-wrap items-center gap-x-1.5 font-medium [overflow-wrap:anywhere]">
                {change.before !== null ? (
                  <>
                    <span className="font-normal text-muted-foreground"><span className="sr-only">{w.before}: </span>{change.before}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="sr-only">{w.after}: </span>
                  </>
                ) : null}
                <span className="min-w-0">{change.after}</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-sm text-muted-foreground">{w.noFields}</p>
      )}
      {all.length ? (
        <details className="text-[13px]">
          <summary className="inline-flex min-h-8 cursor-pointer items-center rounded text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11">{w.technical}</summary>
          <ul className="space-y-1.5 rounded-xl bg-card p-3 font-mono text-xs">
            {all.map((change) => (
              <li key={change.field} className="[overflow-wrap:anywhere]"><b>{change.field}</b>: {raw(change.before)} → {raw(change.after)}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/** Everything one press of a button saved, the main change first. */
export function AuditEventDetails({ event, names, w }: { event: AuditEvent; names: AuditNames; w: AuditWords }) {
  const href = auditHref(event.main);
  return (
    <>
      {event.rows.map((row) => (
        <div key={row.id} className="space-y-2 border-b pb-3 last-of-type:border-b-0 last-of-type:pb-0">
          {event.rows.length > 1 ? (
            <p className="text-sm leading-snug font-semibold [overflow-wrap:anywhere]">
              <span className="first-letter:uppercase inline-block">{auditDid(row, w).replace(/^ay /, "")}</span> <span className="font-normal text-muted-foreground">{auditSubject(row, names, w).what}</span>
            </p>
          ) : null}
          <AuditChanges row={row} names={names} w={w} />
        </div>
      ))}
      {href ? (
        <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-5 text-sm font-semibold outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50">
          {w.open}
          <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </>
  );
}
