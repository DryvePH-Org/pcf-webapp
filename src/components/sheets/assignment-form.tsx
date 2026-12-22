"use client";

import { useState } from "react";
import { usePending } from "@/lib/use-single-flight";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { configureWorkbook } from "@/actions/sheets";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SheetProblem } from "@/components/sheets/sheet-problem";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OptionSelect } from "@/components/shared/option-select";
import { ReadSheetButton } from "@/components/sheets/read-sheet-button";
import { CLOSED_BOOK_MESSAGE, isBookOpen } from "@/lib/sheets/open-books";
import type { Workbook, SheetTab } from "@/lib/sheets/types";
import { Lock } from "lucide-react";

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
  const router = useRouter();
  const [custodian, setCustodian] = useState(book.custodian_id ?? "");
  const [fund, setFund] = useState(book.fund_id ?? "");
  const [enabled, setEnabled] = useState(book.enabled);
  const [pending, setPending, isBusy] = usePending();
  const [error, setError] = useState("");
  const eligibleFunds = funds.filter((item) =>
    assignments.some(
      (link) => link.custodian_id === custodian && link.fund_id === item.id,
    ),
  );
  // The tab of the latest replenishment. The app moves it, not this form.
  const tab = (book.catalog as unknown as SheetTab[]).find((item) => item.sheetId === book.active_sheet_id);
  const ready = Boolean(custodian && eligibleFunds.some((item) => item.id === fund));
  const changed = custodian !== (book.custodian_id ?? "") || fund !== (book.fund_id ?? "") || enabled !== book.enabled;
  const prefix = `workbook-${book.id}`;
  if (!isBookOpen(book.id)) {
    return (
      <Card className="opacity-80">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{book.name}</CardTitle>
            <Badge variant="outline" className="gap-1">
              <Lock className="size-3" aria-hidden />
              Not open yet
            </Badge>
          </div>
          <CardDescription>{CLOSED_BOOK_MESSAGE}</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (isBusy()) return;
    setPending(true);
        setError("");
        try {
          const result = await configureWorkbook({
            id: book.id as "operations",
            custodian: custodian || null,
            fund: fund || null,
            enabled,
          });
          if (result.ok) {
            toast.success("Assignment saved");
            router.refresh();
          } else setError(result.error ?? "Could not save assignment.");
        } catch {
          setError("Could not save assignment.");
        } finally {
          setPending(false);
        }
      }}
    >
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{book.name}</CardTitle>
            <Badge variant={book.enabled ? "secondary" : "outline"}>
              {book.enabled ? "Grokbot is on" : "Grokbot is off"}
            </Badge>
          </div>
          <CardDescription>
            <a
              className="tap-link underline underline-offset-4"
              href={`https://docs.google.com/spreadsheets/d/${book.spreadsheet_id}/edit${tab ? `#gid=${tab.sheetId}` : ""}`}
              target="_blank"
              rel="noreferrer"
            >
              Open the current tab in Google Sheets
            </a>
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${prefix}-custodian`}>Custodian</Label>
              <OptionSelect
                id={`${prefix}-custodian`}
                value={custodian}
                onValueChange={(value) => {
                  setCustodian(value);
                  if (
                    !assignments.some(
                      (link) =>
                        link.custodian_id === value && link.fund_id === fund,
                    )
                  ) {
                    setFund("");
                    setEnabled(false);
                  }
                }}
                disabled={pending}
                options={[
                  { value: "", label: "Unassigned" },
                  ...custodians.map((person) => ({
                    value: person.id,
                    label: person.full_name,
                  })),
                ]}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${prefix}-fund`}>Fund</Label>
              <OptionSelect
                id={`${prefix}-fund`}
                value={fund}
                onValueChange={(value) => {
                  setFund(value);
                  if (!value) setEnabled(false);
                }}
                disabled={pending || !eligibleFunds.length}
                options={[
                  {
                    value: "",
                    label: custodian
                      ? "Choose assigned fund"
                      : "Choose a custodian first",
                  },
                  ...eligibleFunds.map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                ]}
              />
            </div>
          </div>
          <div className="space-y-1 rounded-lg border bg-muted/30 p-3">
            <p className="text-[13px] font-medium text-muted-foreground">Current sheet tab</p>
            <p className="font-medium break-words">{tab?.title ?? "No tab yet"}</p>
            <p className="text-sm text-muted-foreground">
              New expenses go here. You do not set this: when the approver approves a replenishment, Grokbot opens the next tab and this changes by itself.
            </p>
          </div>
          <Label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
              checked={enabled}
              disabled={pending || (!enabled && !ready)}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            Let Grokbot write this fund&apos;s Google Sheet
          </Label>
          {!enabled ? (
            <p className="text-sm text-muted-foreground">
              While this is off, liquidations of this fund cannot be approved and its replenishments open no tab.
            </p>
          ) : null}
          {custodian && !eligibleFunds.length && (
            <p className="text-sm text-muted-foreground">
              This custodian has no active funds. Assign one under{" "}
              <a className="tap-link underline" href="/funds">
                Fund assignments
              </a>
              .
            </p>
          )}
          <SheetProblem syncError={book.sync_error} />
          {canReadNow && book.enabled ? <ReadSheetButton book={book.id} /> : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={pending || !changed || (enabled && !ready)}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            {pending ? "Saving…" : "Save assignment"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
