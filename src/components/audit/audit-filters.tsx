"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

import { OptionSelect } from "@/components/shared/option-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { AUDIT_DOINGS, AUDIT_GROUPS, type AuditGroup } from "@/lib/audit";
import { auditUrl, type AuditFilters } from "@/lib/audit-url";
import { cn } from "@/lib/utils";

const chip = "inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11";
const box = "flex min-w-0 flex-col gap-1.5 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:bg-card";

/** Finding changes: what kind at once; then the person, the action and the days. */
export function AuditFilterForm({ filters, people, periods }: {
  filters: AuditFilters;
  people: { id: string; full_name: string }[];
  /** the ready-made periods, each with its first and last day */
  periods: { key: string; label: string; from: string; to: string }[];
}) {
  const w = useMessages().audit;
  const router = useRouter();
  const ready = !filters.from && !filters.to ? "" : (periods.find((one) => one.from === filters.from && one.to === filters.to)?.key ?? "choose");
  const [choosing, setChoosing] = useState(false);
  const period = choosing ? "choose" : ready;
  const go = (next: Partial<AuditFilters>) => router.push(auditUrl(filters, { ...next, page: 1 }), { scroll: false });
  const groups: [AuditGroup | "", string][] = [["", w.groups.all], ...(Object.keys(AUDIT_GROUPS) as AuditGroup[]).map((key): [AuditGroup, string] => [key, w.groups[key]])];
  const active = Boolean(filters.group || filters.did || filters.who || filters.from || filters.to);
  return (
    <section aria-label={w.filters} className="space-y-3">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {groups.map(([key, label]) => {
          const on = filters.group === key;
          return (
            <li key={key || "all"}>
              <Link href={auditUrl(filters, { group: key, page: 1 })} scroll={false} aria-current={on ? "true" : undefined} className={cn(chip, on ? "bg-foreground text-background" : "bg-card ring-1 ring-input ring-inset hover:bg-accent")}>{label}</Link>
            </li>
          );
        })}
      </ul>
      <div className="grid grid-cols-2 items-end gap-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
        <div className={cn(box, "max-lg:col-span-2")}>
          <Label htmlFor="audit-who" className="text-[13px] text-muted-foreground">{w.who}</Label>
          <OptionSelect id="audit-who" value={filters.who} onValueChange={(who) => go({ who })} options={[{ value: "", label: w.anyone }, ...people.map((person) => ({ value: person.id, label: person.full_name }))]} />
        </div>
        <div className={box}>
          <Label htmlFor="audit-did" className="text-[13px] text-muted-foreground">{w.what}</Label>
          <OptionSelect id="audit-did" value={filters.did} onValueChange={(did) => go({ did: did as AuditFilters["did"] })} options={[{ value: "", label: w.anything }, ...AUDIT_DOINGS.map((key) => ({ value: key, label: w.actions[key] }))]} />
        </div>
        <div className={box}>
          <Label htmlFor="audit-when" className="text-[13px] text-muted-foreground">{w.when}</Label>
          <OptionSelect
            id="audit-when"
            value={period}
            onValueChange={(key) => {
              setChoosing(key === "choose");
              if (key === "choose") return;
              const one = periods.find((item) => item.key === key);
              go({ from: one?.from ?? "", to: one?.to ?? "" });
            }}
            options={[{ value: "", label: w.anyDay }, ...periods.map((one) => ({ value: one.key, label: one.label })), { value: "choose", label: w.choose }]}
          />
        </div>
        {active ? <Button variant="outline" className="h-11 px-4 max-lg:col-span-2" nativeButton={false} render={<Link href="/audit" scroll={false} onClick={() => setChoosing(false)} />}><X />{w.clear}</Button> : null}
      </div>
      {period === "choose" ? (
        <form
          key={`${filters.from}|${filters.to}`}
          className="grid grid-cols-2 items-end gap-2 sm:flex"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const days = [String(data.get("from") ?? ""), String(data.get("to") ?? "")];
            // typed the wrong way around: the earlier day is the first one
            if (days[0] && days[1] && days[0] > days[1]) days.reverse();
            setChoosing(false);
            go({ from: days[0], to: days[1] });
          }}
        >
          <div className="min-w-0 space-y-1.5"><Label htmlFor="audit-from" className="text-[13px] text-muted-foreground">{w.from}</Label><Input id="audit-from" type="date" name="from" defaultValue={filters.from} className="h-11" /></div>
          <div className="min-w-0 space-y-1.5"><Label htmlFor="audit-to" className="text-[13px] text-muted-foreground">{w.to}</Label><Input id="audit-to" type="date" name="to" defaultValue={filters.to} className="h-11" /></div>
          <Button type="submit" className="h-11 px-6 max-sm:col-span-2">{w.show}</Button>
        </form>
      ) : null}
    </section>
  );
}
