"use client";
import { useState } from "react";
import Link from "@/components/shared/link";
import { CalendarDays, Search, SlidersHorizontal, X } from "lucide-react";

import { GoForm } from "@/components/shared/go-form";
import { OptionSelect } from "@/components/shared/option-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMessages } from "@/i18n/client";
import { accountingUrl, type AccountingFilters } from "@/lib/accounting";
import type { SheetTab } from "@/lib/sheets/types";
import { useGo } from "@/lib/going";
import { cn } from "@/lib/utils";

const chip = "inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&_svg]:size-4";
const chipOn = "bg-foreground text-background";
const chipOff = "bg-card ring-1 ring-input ring-inset hover:bg-accent";

/** Finding expenses: search, the period and the workbook at once; the rest behind one button. */
export function AccountingFilterForm({ filters, books, custodians, categories, companies, periodLabel, active }: {
  filters: AccountingFilters;
  books: { id: string; name: string; catalog: SheetTab[] }[];
  custodians: { id: string; name: string }[];
  categories: string[];
  companies: string[];
  /** the period in words */
  periodLabel: string;
  /** the filters in use besides the period and the workbook, each with the page without it */
  active: { key: string; label: string; href: string }[];
}) {
  const w = useMessages().accounting.find;
  const go = useGo();
  const [period, setPeriod] = useState(filters.period),
    [month, setMonth] = useState(filters.month),
    [from, setFrom] = useState(filters.from),
    [to, setTo] = useState(filters.to),
    [book, setBook] = useState(filters.book),
    [tab, setTab] = useState(filters.tab),
    [source, setSource] = useState(filters.source),
    [showAll, setShowAll] = useState(false);
  const selected = books.find((item) => item.id === book);
  const chosen = filters.period === "month" || filters.period === "custom";
  const quick = ["all", "current", "latest"] as const;
  return (
    <GoForm className="space-y-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        <Label htmlFor="accounting-q" className="sr-only">{w.label}</Label>
        <div className="flex min-w-0 flex-1 basis-72 gap-2">
          <Input id="accounting-q" name="q" type="search" maxLength={150} defaultValue={filters.q} placeholder={w.placeholder} className="h-11 bg-card" />
          <Button type="submit" className="h-11 px-4 max-sm:size-11 max-sm:p-0"><Search /><span className="max-sm:sr-only">{w.search}</span></Button>
        </div>
        <div className="min-w-0 flex-1 basis-40 sm:max-w-72 [&_[data-slot=select-trigger]]:h-11 [&_[data-slot=select-trigger]]:bg-card">
          <Label htmlFor="accounting-book" className="sr-only">{w.workbook}</Label>
          <OptionSelect
            id="accounting-book"
            name="book"
            value={book}
            onValueChange={(value) => {
              setBook(value);
              setTab("");
              go(accountingUrl(filters, { book: value, tab: "", page: 1 }), { scroll: false });
            }}
            options={[{ value: "", label: w.allWorkbooks }, ...books.map((item) => ({ value: item.id, label: item.name }))]}
          />
        </div>
        <Button type="button" variant="outline" className="h-11 px-4" aria-expanded={showAll} aria-controls="accounting-filters" onClick={() => setShowAll((value) => !value)}>
          <SlidersHorizontal />
          {showAll ? w.hide : `${w.filters}${active.length ? ` · ${active.length}` : ""}`}
        </Button>
      </div>

      <ul aria-label={w.period} className="flex flex-wrap gap-2">
        {quick.map((one) => (
          <li key={one}>
            <Link href={accountingUrl(filters, { period: one, date_status: "", page: 1 })} scroll={false} aria-current={filters.period === one ? "true" : undefined} className={cn(chip, filters.period === one ? chipOn : chipOff)}>{w.periods[one]}</Link>
          </li>
        ))}
        <li>
          <button type="button" aria-current={chosen ? "true" : undefined} className={cn(chip, chosen ? chipOn : chipOff)} onClick={() => { if (!chosen) setPeriod("custom"); setShowAll(true); }}>
            <CalendarDays aria-hidden />
            {chosen ? periodLabel : w.chooseDates}
          </button>
        </li>
      </ul>

      {active.length ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{w.active}</span>
          {active.map((one) => (
            <Link key={one.key} href={one.href} scroll={false} aria-label={w.remove(one.label)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-soft px-3 font-semibold text-brand-text outline-none [overflow-wrap:anywhere] hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11">
              {one.label}
              <X className="size-3.5 shrink-0" aria-hidden />
            </Link>
          ))}
        </div>
      ) : null}

      {/* closed, the fields stay in the form so a search keeps them */}
      <div id="accounting-filters" className={cn("space-y-4 rounded-[1.25rem] bg-card p-4 ring-1 ring-foreground/[0.03] sm:p-5.5 dark:ring-foreground/10", !showAll && "hidden")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="accounting-source">{w.source}</Label>
              <OptionSelect
                id="accounting-source"
                name="source"
                value={source}
                onValueChange={(value) => {
                  setSource(value === "sheet" ? "sheet" : "database");
                  setTab("");
                }}
                options={[
                  { value: "database", label: w.sources.database },
                  { value: "sheet", label: w.sources.sheet },
                ]}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="accounting-period">{w.period}</Label>
              <OptionSelect
                id="accounting-period"
                name="period"
                value={period}
                onValueChange={setPeriod}
                options={[
                  { value: "latest", label: w.periods.latest },
                  { value: "current", label: w.periods.current },
                  { value: "month", label: w.periods.month },
                  { value: "custom", label: w.periods.custom },
                  { value: "all", label: w.periods.all },
                ]}
              />
            </div>
            {period === "month" ? (
              <div className="space-y-2">
                <Label htmlFor="accounting-month">{w.month}</Label>
                <Input
                  id="accounting-month"
                  name="month"
                  type="month"
                  value={month}
                  onChange={(event) => {
                    setMonth(event.target.value);
                    setPeriod("month");
                  }}
                />
              </div>
            ) : null}
            {period === "custom" ? (
              <>
                <div className="space-y-2">
                  <Label htmlFor="accounting-from">{w.from}</Label>
                  <Input
                    id="accounting-from"
                    name="from"
                    type="date"
                    value={from}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      setPeriod("custom");
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="accounting-to">{w.to}</Label>
                  <Input
                    id="accounting-to"
                    name="to"
                    type="date"
                    value={to}
                    onChange={(event) => {
                      setTo(event.target.value);
                      setPeriod("custom");
                    }}
                  />
                </div>
              </>
            ) : null}
              <div className="min-w-0 space-y-2">
                <Label htmlFor="accounting-custodian">{w.custodian}</Label>
                <OptionSelect
                  id="accounting-custodian"
                  name="custodian"
                  defaultValue={filters.custodian}
                  options={[
                    { value: "", label: w.allCustodians },
                    { value: "unassigned", label: w.unassigned },
                    ...custodians.map((item) => ({
                      value: item.id,
                      label: item.name,
                    })),
                  ]}
                />
              </div>

              {source === "sheet" ? (
              <div className="min-w-0 space-y-2">
                <Label htmlFor="accounting-tab">{w.tab}</Label>
                <OptionSelect
                  id="accounting-tab"
                  name="tab"
                  value={tab}
                  onValueChange={setTab}
                  disabled={!book}
                  options={[
                    {
                      value: "",
                      label: book
                        ? w.allTabs
                        : w.chooseWorkbook,
                    },
                    ...(selected?.catalog ?? []).map((item) => ({
                      value: String(item.sheetId),
                      label: item.title,
                    })),
                  ]}
                />
              </div>
              ) : null}
              <div className="min-w-0 space-y-2">
                <Label htmlFor="accounting-category">{w.category}</Label>
                <OptionSelect
                  id="accounting-category"
                  name="category"
                  defaultValue={filters.category}
                  options={[
                    { value: "", label: w.allTags },
                    ...categories.map((value) => ({ value, label: value })),
                  ]}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-classification">
                  {w.classification}
                </Label>
                <OptionSelect
                  id="accounting-classification"
                  name="classification"
                  defaultValue={filters.classification}
                  options={[
                    { value: "", label: w.allClassifications },
                    { value: "CE", label: "CE" },
                    { value: "NCE", label: "NCE" },
                    { value: "other", label: w.otherClass },
                  ]}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-company">{w.company}</Label>
                <OptionSelect
                  id="accounting-company"
                  name="company"
                  defaultValue={filters.company}
                  options={[
                    { value: "", label: w.allCompanies },
                    ...companies.map((value) => ({ value, label: value })),
                  ]}
                />
              </div>
              {(["person", "supplier", "plate", "tin"] as const).map(
                (field) => (
                  <div key={field} className="space-y-2">
                    <Label htmlFor={`accounting-${field}`}>
                      {w[field]}
                    </Label>
                    <Input
                      id={`accounting-${field}`}
                      name={field}
                      maxLength={300}
                      defaultValue={filters[field]}
                      placeholder={w.contains}
                    />
                  </div>
                ),
              )}
              <div className="space-y-2">
                <Label htmlFor="accounting-receipt">{w.receipt}</Label>
                <OptionSelect
                  id="accounting-receipt"
                  name="receipt"
                  defaultValue={filters.receipt}
                  options={[
                    { value: "", label: w.receipts[""] },
                    { value: "present", label: w.receipts.present },
                    { value: "missing", label: w.receipts.missing },
                  ]}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounting-date-status">
                  {w.dates}
                </Label>
                <OptionSelect
                  id="accounting-date-status"
                  name="date_status"
                  defaultValue={filters.date_status}
                  onValueChange={(value) => {
                    if (value === "missing") {
                      setPeriod("all");
                      setFrom("");
                      setTo("");
                    }
                  }}
                  options={[
                    { value: "", label: w.anyDate },
                    { value: "missing", label: w.missingDates },
                  ]}
                />
              </div>
              <Label className="flex min-h-11 items-center gap-3 sm:col-span-2">
                <input
                  className="size-4 accent-primary"
                  type="checkbox"
                  name="repeats"
                  value="1"
                  defaultChecked={filters.repeats}
                />
                {w.repeats}
              </Label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="h-11 max-sm:flex-1" nativeButton={false} render={<Link href="/accounting" />}>{w.reset}</Button>
          <Button type="submit" className="h-11 max-sm:flex-1"><Search />{w.apply}</Button>
        </div>
      </div>
    </GoForm>
  );
}
