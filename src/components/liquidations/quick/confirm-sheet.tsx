"use client";

import { useState } from "react";

import { NaButton } from "@/components/shared/na-button";
import { OptionSelect } from "@/components/shared/option-select";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { formatDate } from "@/lib/dates";
import { formatPHP, parseMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

import { spentCents, type QuickLine } from "./quick-state";

// Before submitting: the department, every cost to tick one by one, and one question about costs with no receipt.
// Submit stays off until all of it is done, so nothing is forgotten.
export function ConfirmSheet({
  open,
  onOpenChange,
  lines,
  unspent,
  received,
  department,
  departments,
  onDepartment,
  plateAll,
  onPlateAll,
  pending,
  onForgot,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: QuickLine[];
  unspent: string;
  received: string;
  department: string;
  departments: string[];
  onDepartment: (value: string) => void;
  plateAll: string;
  onPlateAll: (value: string) => void;
  pending: boolean;
  onForgot: () => void;
  onSubmit: () => void;
}) {
  const m = useMessages().quick;
  const [ticks, setTicks] = useState<string[]>([]);
  const [answered, setAnswered] = useState(false);
  const listed = (value: string) => departments.some((name) => name.toUpperCase() === value.trim().toUpperCase());
  const [typing, setTyping] = useState(() => departments.length === 0 || (department.trim() !== "" && !listed(department)));
  const ids = lines.length ? lines.map((line) => line.id) : ["none"];
  const missing = ids.filter((id) => !ticks.includes(id)).length;
  const noDept = lines.length > 0 && !department.trim();
  const left = (parseMoney(received) ?? 0) - spentCents(lines);
  const ready = !missing && answered && !noDept;
  const tick = (id: string, on: boolean) => setTicks((current) => (on ? [...current, id] : current.filter((other) => other !== id)));
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setTicks([]);
          setAnswered(false);
        }
        onOpenChange(next);
      }}
      title={m.confirmTitle}
      description={m.confirmHint}
      className="sm:max-w-xl"
    >
      <div className="grid gap-4">
        {lines.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="quick-department">{m.department}</Label>
              {typing ? (
                <Input id="quick-department" maxLength={100} value={department} onChange={(event) => onDepartment(event.target.value)} aria-invalid={noDept} />
              ) : (
                <OptionSelect
                  id="quick-department"
                  value={departments.find((name) => name.toUpperCase() === department.trim().toUpperCase()) ?? ""}
                  options={[
                    ...(department.trim() ? [] : [{ value: "", label: m.chooseDepartment }]),
                    ...departments.map((name) => ({ value: name, label: name })),
                    { value: "__other", label: m.otherDepartment },
                  ]}
                  onValueChange={(value) => {
                    // the "Choose" placeholder leaves the list once a department is picked, and the select then
                    // reports an empty value; that is not the requester clearing it
                    if (!value) return;
                    if (value === "__other") {
                      setTyping(true);
                      onDepartment("");
                    } else onDepartment(value);
                  }}
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-plate-all">{m.plateAll} <span className="font-normal text-muted-foreground">{m.optional}</span></Label>
              <div className="relative">
                <Input id="quick-plate-all" maxLength={40} className="pr-14" value={plateAll} onChange={(event) => onPlateAll(event.target.value)} />
                <NaButton inline value={plateAll} onChange={onPlateAll} />
              </div>
            </div>
          </div>
        ) : null}
        <ul className="divide-y rounded-xl border">
          {lines.length ? (
            lines.map((line) => (
              <li key={line.id}>
                <label className="flex cursor-pointer items-start gap-3 p-3">
                  <input type="checkbox" className="mt-1 size-4.5 accent-primary" checked={ticks.includes(line.id)} onChange={(event) => tick(line.id, event.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{line.particulars}</span>
                    <span className="block text-xs text-muted-foreground">
                      {line.noReceipt ? `${m.tagNoReceipt}${line.reason ? `: ${line.reason}` : ""}` : m.receipt}
                      {line.date ? ` · ${formatDate(line.date)}` : ""}
                      {line.plate && line.plate !== "N/A" ? ` · ${line.plate}` : ""}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{formatPHP((parseMoney(line.amount) ?? 0) / 100)}</span>
                </label>
              </li>
            ))
          ) : (
            <li>
              <label className="flex cursor-pointer items-start gap-3 p-3">
                <input type="checkbox" className="mt-1 size-4.5 accent-primary" checked={ticks.includes("none")} onChange={(event) => tick("none", event.target.checked)} />
                <span>
                  <span className="block font-medium">{m.nothingSpent}</span>
                  <span className="block text-xs text-muted-foreground">{unspent}</span>
                </span>
              </label>
            </li>
          )}
          {lines.length ? (
            <li className="flex justify-between bg-muted/50 p-3 font-semibold">
              <span>{m.costs(lines.length)}</span>
              <span className="tabular-nums">{formatPHP(spentCents(lines) / 100)}</span>
            </li>
          ) : null}
        </ul>
        <div className={cn("rounded-xl border border-l-4 p-4", answered ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40" : "border-amber-300 bg-amber-50 dark:bg-amber-950/40")}>
          <p className="font-semibold">{m.everything}</p>
          <p className="text-sm">{m.everythingHint}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant={answered ? "default" : "outline"} onClick={() => setAnswered(true)}>{m.yesAll}</Button>
            <Button size="sm" variant="outline" onClick={onForgot}>{m.forgotOne}</Button>
          </div>
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">{m.received}</dt>
          <dd className="text-right tabular-nums">{formatPHP(received)}</dd>
          <dt className="text-muted-foreground">{m.spent}</dt>
          <dd className="text-right tabular-nums">{formatPHP(spentCents(lines) / 100)}</dd>
          <dt className="font-semibold">{left >= 0 ? m.youReturn : m.paidToYou}</dt>
          <dd className="text-right font-semibold tabular-nums">{formatPHP(Math.abs(left) / 100)}</dd>
        </dl>
        <div className="sticky -bottom-4 -mx-4 flex justify-end gap-2 border-t bg-popover px-4 pt-3 pb-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>{m.back}</Button>
          <Button disabled={!ready || pending} onClick={onSubmit}>
            {pending ? m.submitting : noDept ? m.chooseDept : missing ? m.tickMore(missing) : !answered ? m.answerFirst : m.submit}
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
}
