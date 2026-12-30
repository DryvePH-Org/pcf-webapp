"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { configureWorkbook } from "@/actions/sheets";
import { Callout } from "@/components/shared/callout";
import { OpenLine, Pill } from "@/components/shared/glance";
import { OptionSelect } from "@/components/shared/option-select";
import { ReadSheetButton } from "@/components/sheets/read-sheet-button";
import { SheetProblem } from "@/components/sheets/sheet-problem";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { isBookOpen } from "@/lib/sheets/open-books";
import type { Workbook, SheetTab } from "@/lib/sheets/types";
import { usePending } from "@/lib/use-single-flight";
import { cn } from "@/lib/utils";

/** One workbook: who handles it, in one line that opens to its form. One the app could not read is already open. */
export function WorkbookAssignment({
  book,
  custodians,
  funds,
  assignments,
  canReadNow = false,
}: {
  canReadNow?: boolean;
  book: Workbook;
  custodians: { id: string; full_name: string }[];
  funds: { id: string; name: string }[];
  assignments: { fund_id: string; custodian_id: string }[];
}) {
  const messages = useMessages().sheets;
  const w = messages.assign;
  const router = useRouter();
  const [custodian, setCustodian] = useState(book.custodian_id ?? "");
  const [fund, setFund] = useState(book.fund_id ?? "");
  const [enabled, setEnabled] = useState(book.enabled);
  const [pending, setPending, isBusy] = usePending();
  const [error, setError] = useState("");
  const eligibleFunds = funds.filter((item) => assignments.some((link) => link.custodian_id === custodian && link.fund_id === item.id));
  // Each fund writes to one fixed tab (targets.ts), so there is nothing to choose here.
  const tab = (book.catalog as unknown as SheetTab[]).find((item) => item.sheetId === book.active_sheet_id);
  const ready = Boolean(custodian && eligibleFunds.some((item) => item.id === fund));
  const changed = custodian !== (book.custodian_id ?? "") || fund !== (book.fund_id ?? "") || enabled !== book.enabled;
  const prefix = `workbook-${book.id}`;
  if (!isBookOpen(book.id)) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-background px-3.5 py-3">
        <span className="min-w-0">
          <span className="block text-[15px] leading-snug font-semibold">{book.name}</span>
          <span className="block text-[13px] leading-snug text-muted-foreground">{w.closedSay}</span>
        </span>
        <Pill tone="none">{w.closed}</Pill>
      </li>
    );
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (isBusy()) return;
    setPending(true);
    setError("");
    try {
      const result = await configureWorkbook({ id: book.id as "operations", custodian: custodian || null, fund: fund || null, enabled });
      if (result.ok) {
        toast.success(w.saved);
        router.refresh();
      } else setError(result.error ?? w.saveFailed);
    } catch {
      setError(w.saveFailed);
    } finally {
      setPending(false);
    }
  }

  return (
    <OpenLine
      face={book.name}
      title={book.name}
      open={Boolean(book.sync_error)}
      note={
        <>
          {custodians.find((person) => person.id === book.custodian_id)?.full_name ?? w.noCustodian} · {funds.find((item) => item.id === book.fund_id)?.name ?? w.noFund}
          <span className="block">{tab?.title ?? w.noTab}</span>
        </>
      }
      pill={<Pill tone={book.enabled ? "good" : "none"}>{book.enabled ? w.grokbotOn : w.grokbotOff}</Pill>}
    >
      <form onSubmit={save} className="space-y-4">
        {error ? <Callout tone="danger" title={w.saveFailed}>{error === w.saveFailed ? null : error}</Callout> : null}
        <SheetProblem syncError={book.sync_error} w={messages.problem} />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${prefix}-custodian`}>{w.custodian}</Label>
            <OptionSelect
              id={`${prefix}-custodian`}
              value={custodian}
              onValueChange={(value) => {
                setCustodian(value);
                if (!assignments.some((link) => link.custodian_id === value && link.fund_id === fund)) {
                  setFund("");
                  setEnabled(false);
                }
              }}
              disabled={pending}
              options={[{ value: "", label: w.unassigned }, ...custodians.map((person) => ({ value: person.id, label: person.full_name }))]}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${prefix}-fund`}>{w.fund}</Label>
            <OptionSelect
              id={`${prefix}-fund`}
              value={fund}
              onValueChange={(value) => {
                setFund(value);
                if (!value) setEnabled(false);
              }}
              disabled={pending || !eligibleFunds.length}
              options={[{ value: "", label: custodian ? w.chooseFund : w.chooseCustodian }, ...eligibleFunds.map((item) => ({ value: item.id, label: item.name }))]}
            />
          </div>
        </div>
        {custodian && !eligibleFunds.length ? (
          <p className="text-sm text-muted-foreground">
            {w.noFunds} <a className="tap-link font-semibold text-brand-text underline-offset-4 hover:underline" href="/funds">{w.fundAssignments}</a>.
          </p>
        ) : null}
        <div>
          <p className="text-[13px] text-muted-foreground">{w.tab}</p>
          <p className="font-medium [overflow-wrap:anywhere]">{tab?.title ?? w.noTab}</p>
          <p className="text-[13px] leading-snug text-muted-foreground">{w.tabSay}</p>
        </div>
        <div className={cn("rounded-2xl px-3.5 py-2", enabled ? "bg-card" : "bg-wait-soft")}>
          <Label className="flex min-h-11 items-center gap-3 text-[15px] leading-snug">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
              checked={enabled}
              disabled={pending || (!enabled && !ready)}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            {w.allow}
          </Label>
          {!enabled ? <p className="pb-2 text-sm leading-snug text-wait">{w.offSay}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="h-12 px-6 text-[15px] max-sm:w-full" disabled={pending || !changed || (enabled && !ready)}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            {pending ? w.saving : w.save}
          </Button>
          <Button
            variant="outline"
            className="h-auto min-h-12 px-5 text-[15px] whitespace-normal max-sm:w-full"
            nativeButton={false}
            render={<a href={`https://docs.google.com/spreadsheets/d/${book.spreadsheet_id}/edit${tab ? `#gid=${tab.sheetId}` : ""}`} target="_blank" rel="noreferrer" />}
          >
            {w.open}
            <ArrowUpRight />
          </Button>
        </div>
        {canReadNow && book.enabled ? <ReadSheetButton book={book.id} /> : null}
      </form>
    </OpenLine>
  );
}
